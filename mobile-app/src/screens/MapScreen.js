import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';

import LiveMap from '../components/LiveMap';
import { avatarFilePart, postMultipart } from '../utils/multipart';
import { applyUpdateAndReload, checkAndApplyUpdate } from '../utils/updates';
import { ENDPOINTS, POLL_INTERVAL_MS } from '../config/api';
import { startBackgroundLocation } from '../tasks/backgroundLocation';

const DEFAULT_REGION = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 30,
  longitudeDelta: 30,
};

const FOCUS_DELTA = 0.012;

const NEARBY_RADIUS_KM = 5;

function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (value) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function messageStatusLabel(item) {
  if (item.status === 'sending') return 'Sending…';
  if (item.status === 'failed') return 'Failed';
  if (item.is_read) return 'Seen';
  return 'Not seen';
}

export default function MapScreen({ token, user, onLogout, onUserUpdate }) {
  const mapRef = useRef(null);
  const centeredRef = useRef(false);
  const lastSentAtRef = useRef(0);
  const chatScrollRef = useRef(null);
  const appActiveRef = useRef(true);

  const [currentLocation, setCurrentLocation] = useState(null);
  const [users, setUsers] = useState([]);
  const [locationError, setLocationError] = useState('');
  const [backgroundNotice, setBackgroundNotice] = useState('');
  const [foregroundGranted, setForegroundGranted] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [lastSynced, setLastSynced] = useState(null);
  const [chatUser, setChatUser] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatError, setChatError] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [unreadPublic, setUnreadPublic] = useState(0);
  const [meetup, setMeetup] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinMessage, setPinMessage] = useState('');
  const [pinError, setPinError] = useState('');
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateMessage, setUpdateMessage] = useState('');
  const [showHearts, setShowHearts] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);

  const [heartsAnim] = useState(() => new Animated.Value(0));

  const sendLocation = useCallback(
    async (coords) => {
      try {
        const response = await fetch(ENDPOINTS.updateLocation, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            latitude: coords.latitude,
            longitude: coords.longitude,
          }),
        });

        if (response.status === 401) {
          onLogout();
        }
      } catch {
        // Silent: the next GPS tick will retry.
      }
    },
    [token, onLogout]
  );

  const handleLocation = useCallback(
    (coords) => {
      setCurrentLocation({
        latitude: coords.latitude,
        longitude: coords.longitude,
      });

      const now = Date.now();
      if (now - lastSentAtRef.current >= POLL_INTERVAL_MS) {
        lastSentAtRef.current = now;
        sendLocation(coords);
      }

      if (!centeredRef.current && mapRef.current) {
        centeredRef.current = true;
        mapRef.current.focus(coords.latitude, coords.longitude);
      }
    },
    [sendLocation]
  );

  useEffect(() => {
    let cancelled = false;
    let subscription = null;

    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();

        if (status !== 'granted') {
          if (!cancelled) {
            setLocationError(
              'Location permission denied. Enable it in your device settings to appear on the live map.'
            );
          }
          return;
        }

        if (!cancelled) setForegroundGranted(true);

        const lastKnown = await Location.getLastKnownPositionAsync({
          maxAge: 60000,
        }).catch(() => null);

        if (lastKnown && !cancelled) {
          handleLocation(lastKnown.coords);
        }

        const current = await Promise.race([
          Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          }).catch(() => null),
          new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
        ]);

        if (current && !cancelled) {
          handleLocation(current.coords);
        }

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: POLL_INTERVAL_MS,
            distanceInterval: 0,
          },
          (position) => {
            if (!cancelled) handleLocation(position.coords);
          },
          (reason) => {
            if (!cancelled) {
              setLocationError(`GPS error: ${reason}`);
            }
          }
        );
      } catch {
        if (!cancelled) {
          setLocationError('Could not start GPS tracking. Check your location settings.');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (subscription) subscription.remove();
    };
  }, [handleLocation]);

  useEffect(() => {
    if (!foregroundGranted) return undefined;

    let active = true;

    startBackgroundLocation().then((result) => {
      if (!active) return;

      if (result === 'started') {
        setBackgroundNotice('');
      } else if (result === 'background-denied') {
        setBackgroundNotice(
          'Allow "All the time" location for MyHero in Settings to keep sharing while the app is closed.'
        );
      } else if (result === 'error') {
        setBackgroundNotice(
          'Background sharing unavailable on this device. The app will keep sharing while it is open.'
        );
      }
    });

    return () => {
      active = false;
    };
  }, [foregroundGranted]);

  const loadUsers = useCallback(async () => {
    try {
      const response = await fetch(ENDPOINTS.getUsers, {
        headers: {
          Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        onLogout();
        return;
      }

      const data = await response.json().catch(() => null);

      if (data && data.success && Array.isArray(data.users)) {
        setUsers(data.users);
        setLastSynced(new Date());
        setConnectionError('');

        const m = data.meetup || null;
        setMeetup((prev) => {
          const prevSig = prev
            ? `${prev.latitude}|${prev.longitude}|${prev.label}`
            : '';
          const nextSig = m
            ? `${m.latitude}|${m.longitude}|${m.label}`
            : '';
          return prevSig === nextSig ? prev : m;
        });
      }
    } catch {
      setConnectionError('Connection lost. Retrying every 3 seconds…');
    }
  }, [token, onLogout]);

  useEffect(() => {
    appActiveRef.current = AppState.currentState === 'active';
    const subscription = AppState.addEventListener('change', (state) => {
      appActiveRef.current = state === 'active';
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let active = true;

    const tick = () => {
      if (active && appActiveRef.current) loadUsers();
    };

    tick();
    const intervalId = setInterval(tick, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [loadUsers]);

  const loadMessages = useCallback(
    async (otherId) => {
      try {
        const response = await fetch(
          `${ENDPOINTS.getMessages}?with_user_id=${otherId}`,
          {
            headers: {
              Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 401) {
          onLogout();
          return;
        }

        const data = await response.json().catch(() => null);

        if (data && data.success && Array.isArray(data.messages)) {
          setChatMessages((prev) => {
            const pending = prev.filter(
              (item) => typeof item.id === 'string' && item.status === 'sending'
            );
            return pending.length
              ? [...data.messages, ...pending]
              : data.messages;
          });
          setChatError('');
        }
      } catch {
        setChatError('Could not load messages.');
      }
    },
    [token, onLogout]
  );

  const loadPublicMessages = useCallback(async () => {
    try {
      const response = await fetch(ENDPOINTS.getPublicMessages, {
        headers: {
          Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        onLogout();
        return;
      }

      const data = await response.json().catch(() => null);

      if (data && data.success && Array.isArray(data.messages)) {
        setChatMessages((prev) => {
          const pending = prev.filter(
            (item) => typeof item.id === 'string' && item.status === 'sending'
          );
          return pending.length
            ? [...data.messages, ...pending]
            : data.messages;
        });
        setChatError('');
      } else if (!response.ok) {
        setChatError(
          `Could not load the conversation (HTTP ${response.status}). Upload the updated backend files.`
        );
      }
    } catch {
      setChatError('Could not load the conversation.');
    }
  }, [token, onLogout]);

  useEffect(() => {
    if (!chatUser || chatUser.is_me) return undefined;

    let active = true;

    const tick = () => {
      if (!active || !appActiveRef.current) return;
      if (chatUser.is_group) {
        loadPublicMessages();
      } else {
        loadMessages(chatUser.id);
      }
    };

    tick();
    const intervalId = setInterval(tick, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [chatUser, loadMessages, loadPublicMessages]);

  const openChat = useCallback(() => {
    setChatUser({
      id: 0,
      name: 'Everyone',
      color: '#6366F1',
      is_group: true,
    });
    setChatMessages([]);
    setChatInput('');
    setChatError('');
  }, []);

  const closeChat = useCallback(() => {
    setChatUser(null);
    setChatMessages([]);
    setChatInput('');
    setChatError('');
    setEditingId(null);
  }, []);

  const sendChatMessage = useCallback(async () => {
    if (!chatUser || chatUser.is_me) return;

    const body = chatInput.trim();
    if (!body || chatSending) return;

    if (editingId) {
      setChatSending(true);
      try {
        const response = await fetch(ENDPOINTS.editMessage, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            message_id: editingId,
            message: body,
            is_public: !!chatUser.is_group,
          }),
        });

        if (response.status === 401) {
          onLogout();
          return;
        }

        const data = await response.json().catch(() => null);

        if (!response.ok || !data || !data.success) {
          throw new Error(data?.message || 'Could not edit the message.');
        }

        setChatMessages((prev) =>
          prev.map((item) =>
            item.id === editingId ? { ...item, body } : item
          )
        );
        setEditingId(null);
        setChatInput('');
        setChatError('');
      } catch (err) {
        setChatError(err.message || 'Could not edit the message.');
      } finally {
        setChatSending(false);
      }
      return;
    }

    const isGroup = !!chatUser.is_group;
    const tempId = `tmp-${Date.now()}`;
    const optimistic = {
      id: tempId,
      body,
      is_mine: true,
      is_read: false,
      status: 'sending',
      name: user.name,
      color: user.color,
      avatar_url: user.avatar_url || null,
    };

    setChatSending(true);
    setChatInput('');
    setChatError('');
    setChatMessages((prev) => [...prev, optimistic]);

    try {
      const response = await fetch(
        isGroup ? ENDPOINTS.sendPublicMessage : ENDPOINTS.sendMessage,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(
            isGroup
              ? { message: body }
              : { to_user_id: chatUser.id, message: body }
          ),
        }
      );

      if (response.status === 401) {
        onLogout();
        return;
      }

      const data = await response.json().catch(() => null);

      if (!response.ok || !data || !data.success) {
        throw new Error(
          data?.message ||
            `Could not send the message (HTTP ${response.status}). Upload the updated backend files.`
        );
      }

      setChatMessages((prev) =>
        prev.map((item) =>
          item.id === tempId ? { ...data.message, status: 'sent' } : item
        )
      );
    } catch (err) {
      setChatMessages((prev) =>
        prev.map((item) =>
          item.id === tempId ? { ...item, status: 'failed' } : item
        )
      );
      setChatError(err.message || 'Could not send the message.');
    } finally {
      setChatSending(false);
    }
  }, [
    chatUser,
    chatInput,
    chatSending,
    editingId,
    token,
    onLogout,
    user.name,
    user.color,
    user.avatar_url,
  ]);

  const startEdit = useCallback((item) => {
    setEditingId(item.id);
    setChatInput(item.body);
    setChatError('');
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setChatInput('');
  }, []);

  const deleteMessage = useCallback(
    async (messageId) => {
      try {
        const response = await fetch(ENDPOINTS.deleteMessage, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            message_id: messageId,
            is_public: !!chatUser?.is_group,
          }),
        });

        if (response.status === 401) {
          onLogout();
          return;
        }

        const data = await response.json().catch(() => null);

        if (!response.ok || !data || !data.success) {
          throw new Error(data?.message || 'Could not delete the message.');
        }

        setChatMessages((prev) =>
          prev.filter((item) => item.id !== messageId)
        );
        setChatError('');
      } catch (err) {
        setChatError(err.message || 'Could not delete the message.');
      }
    },
    [token, onLogout, chatUser]
  );

  const confirmMessageActions = useCallback(
    (item) => {
      if (!item.is_mine || item.status === 'sending') return;

      Alert.alert('Message', item.body, [
        { text: 'Edit', onPress: () => startEdit(item) },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMessage(item.id),
        },
        { text: 'Cancel', style: 'cancel' },
      ]);
    },
    [startEdit, deleteMessage]
  );

  const setMeetupPoint = useCallback(
    async (latitude, longitude) => {
      try {
        const response = await fetch(ENDPOINTS.setMeetup, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ latitude, longitude }),
        });

        const data = await response.json().catch(() => null);

        if (data && data.success) {
          setMeetup(data.meetup || null);
        }
      } catch {
        // Silent: the next users poll will resync the meet-up point.
      }
    },
    [token]
  );

  const clearMeetupPoint = useCallback(async () => {
    try {
      const response = await fetch(ENDPOINTS.setMeetup, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ clear: true }),
      });

      if (response.ok) {
        setMeetup(null);
      }
    } catch {
      // Silent.
    }
  }, [token]);

  const handleMapTap = useCallback(
    (latitude, longitude) => {
      Alert.alert(
        'Set meet-up point?',
        'Place a shared meet-up marker here so everyone sees it?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Set here',
            onPress: () => setMeetupPoint(latitude, longitude),
          },
        ]
      );
    },
    [setMeetupPoint]
  );

  const handleMeetupPress = useCallback(() => {
    Alert.alert('Meet-up point', 'Remove this shared meet-up marker?', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: clearMeetupPoint },
    ]);
  }, [clearMeetupPoint]);

  const handleCheckUpdates = useCallback(async () => {
    if (updateBusy) return;

    setUpdateBusy(true);
    setUpdateMessage('');

    const result = await checkAndApplyUpdate();
    setUpdateBusy(false);

    if (result.status === 'ready') {
      Alert.alert('Update ready', result.message, [
        { text: 'Later', style: 'cancel' },
        { text: 'Restart now', onPress: () => applyUpdateAndReload() },
      ]);
    } else {
      setUpdateMessage(result.message);
    }
  }, [updateBusy]);

  const loadInbox = useCallback(async () => {
    try {
      const response = await fetch(ENDPOINTS.getInbox, {
        headers: {
          Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        onLogout();
        return;
      }

      const data = await response.json().catch(() => null);

      if (data && data.success) {
        setConversations(Array.isArray(data.conversations) ? data.conversations : []);
        setUnreadTotal(Number(data.unread_total) || 0);
        setUnreadPublic(Number(data.unread_public) || 0);
      }
    } catch {
      // Silent: the next inbox poll will retry.
    }
  }, [token, onLogout]);

  useEffect(() => {
    let active = true;

    const tick = () => {
      if (active && appActiveRef.current) loadInbox();
    };

    tick();
    const intervalId = setInterval(tick, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [loadInbox]);

  const openConversation = useCallback(
    (conversation) => {
      setInboxOpen(false);
      setChatUser({
        ...conversation.user,
        is_me: conversation.user.id === user.id,
      });
      setChatMessages([]);
      setChatInput('');
      setChatError('');
    },
    [user.id]
  );

  const changePin = useCallback(async () => {
    if (!/^\d{4}$/.test(oldPin) || !/^\d{4}$/.test(newPin)) {
      setPinError('Both PINs must be exactly 4 digits.');
      return;
    }

    setPinSaving(true);
    setPinError('');
    setPinMessage('');

    try {
      const response = await fetch(ENDPOINTS.changePin, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ old_pin: oldPin, new_pin: newPin }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data || !data.success) {
        throw new Error(data?.message || 'Could not update the PIN.');
      }

      setOldPin('');
      setNewPin('');
      setPinMessage(data.message || 'PIN updated successfully.');
    } catch (err) {
      setPinError(err.message || 'Could not update the PIN.');
    } finally {
      setPinSaving(false);
    }
  }, [oldPin, newPin, token]);

  const changeAvatar = useCallback(async () => {
    if (avatarSaving) return;

    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (permission.status !== 'granted') {
        setPinError('Allow photo access to change your profile photo.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];

      const form = new FormData();
      form.append('avatar', avatarFilePart(asset));

      setAvatarSaving(true);
      setPinError('');
      setPinMessage('');

      const response = await postMultipart(ENDPOINTS.uploadAvatar, form, {
        token,
      });

      const data = response.data;

      if (!response.ok || !data || !data.success) {
        throw new Error(
          data?.message || `Could not update the photo (HTTP ${response.status}).`
        );
      }

      if (onUserUpdate && data.user) {
        await onUserUpdate(data.user);
      }
      setPinMessage('Profile photo updated.');
    } catch (err) {
      setPinError(err.message || 'Could not update the photo.');
    } finally {
      setAvatarSaving(false);
    }
  }, [avatarSaving, token, onUserUpdate]);

  const nearbyCount = useMemo(() => {
    if (!currentLocation) return 0;

    return users.filter(
      (item) =>
        !item.is_me &&
        typeof item.latitude === 'number' &&
        typeof item.longitude === 'number' &&
        distanceKm(
          currentLocation.latitude,
          currentLocation.longitude,
          item.latitude,
          item.longitude
        ) <= NEARBY_RADIUS_KM
    ).length;
  }, [users, currentLocation]);

  useEffect(() => {
    const near = nearbyCount > 0;

    if (!near) return undefined;

    let active = true;

    const popHearts = () => {
      if (!active) return;
      setShowHearts(true);
      heartsAnim.setValue(0);
      Animated.timing(heartsAnim, {
        toValue: 1,
        duration: 2600,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setShowHearts(false);
      });
    };

    popHearts();
    const intervalId = setInterval(popHearts, 6000);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [nearbyCount, heartsAnim]);

  const displayMarkers = useMemo(() => {
    const list = users
      .filter(
        (item) =>
          typeof item.latitude === 'number' &&
          typeof item.longitude === 'number'
      )
      .map((item) => {
        if (item.is_me && currentLocation) {
          return {
            ...item,
            latitude: currentLocation.latitude,
            longitude: currentLocation.longitude,
            status: 'online',
            is_online: true,
          };
        }
        return item;
      });

    const hasSelf = list.some((item) => item.is_me);

    if (!hasSelf && currentLocation) {
      list.push({
        id: 'self',
        name: user.name,
        color: user.color || '#3B82F6',
        avatar_url: user.avatar_url || null,
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
        status: 'online',
        is_online: true,
        is_me: true,
      });
    }

    return list;
  }, [users, currentLocation, user.name, user.color, user.avatar_url]);

  const orderedUsers = useMemo(() => {
    return [...users].sort((a, b) => {
      if (a.is_me && !b.is_me) return -1;
      if (b.is_me && !a.is_me) return 1;
      if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [users]);

  const onlineCount = useMemo(
    () => users.filter((item) => item.is_online).length,
    [users]
  );

  const focusRegion = (latitude, longitude) => {
    if (!mapRef.current) return;
    mapRef.current.focus(latitude, longitude);
  };

  const recenter = () => {
    if (currentLocation) {
      focusRegion(currentLocation.latitude, currentLocation.longitude);
    }
  };

  const initialRegion = useMemo(() => {
    if (typeof user.latitude === 'number' && typeof user.longitude === 'number') {
      return {
        latitude: user.latitude,
        longitude: user.longitude,
        latitudeDelta: FOCUS_DELTA,
        longitudeDelta: FOCUS_DELTA,
      };
    }
    return DEFAULT_REGION;
  }, [user.latitude, user.longitude]);

  const bannerMessage = locationError || backgroundNotice || connectionError;

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <LiveMap
        ref={mapRef}
        markers={displayMarkers}
        initialRegion={initialRegion}
        onMarkerPress={openChat}
        meetup={meetup}
        onMapTap={handleMapTap}
        onMeetupPress={handleMeetupPress}
        style={styles.map}
      />

      {!chatUser ? (
      <SafeAreaView style={styles.headerSafe} pointerEvents="box-none">
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>MyHero Live</Text>
            <View style={styles.headerMeta}>
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: onlineCount > 0 ? '#22C55E' : '#64748B' },
                ]}
              />
              <Text style={styles.headerMetaText}>
                {onlineCount} online · {users.length} total
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.profileButton}
              onPress={() => {
                setSettingsOpen(true);
                setPinError('');
                setPinMessage('');
              }}
              activeOpacity={0.85}
              accessibilityLabel="Open settings"
            >
              {user.avatar_url ? (
                <Image
                  source={{ uri: user.avatar_url }}
                  style={styles.profileImage}
                />
              ) : (
                <View
                  style={[
                    styles.profileImage,
                    styles.chatAvatarFallback,
                    { backgroundColor: user.color || '#3B82F6' },
                  ]}
                >
                  <Text style={styles.chatAvatarText}>
                    {(user.name || '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.logoutButton}
              onPress={onLogout}
              activeOpacity={0.85}
            >
              <Text style={styles.logoutText}>Log out</Text>
            </TouchableOpacity>
          </View>
        </View>

        {bannerMessage ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{bannerMessage}</Text>
          </View>
        ) : null}
      </SafeAreaView>
      ) : null}

      {!currentLocation && !locationError ? (
        <View style={styles.locating} pointerEvents="none">
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={styles.locatingText}>Getting your GPS fix…</Text>
        </View>
      ) : null}

      {!chatUser ? (
      <TouchableOpacity
        style={styles.recenterButton}
        onPress={recenter}
        activeOpacity={0.85}
        accessibilityLabel="Recenter map on my location"
      >
        <Text style={styles.recenterText}>◎</Text>
      </TouchableOpacity>
      ) : null}

      {!chatUser ? (
      <TouchableOpacity
        style={styles.inboxButton}
        onPress={() => {
          setInboxOpen(true);
          loadInbox();
        }}
        activeOpacity={0.85}
        accessibilityLabel="Open message inbox"
      >
        <View style={styles.chatIcon}>
          <View style={styles.inboxChatBubble}>
            <View style={styles.inboxChatDot} />
            <View style={styles.inboxChatDot} />
            <View style={styles.inboxChatDot} />
          </View>
          <View style={styles.inboxChatTail} />
        </View>
        {unreadTotal > 0 ? (
          <View style={styles.unreadBadge}>
            <Text style={styles.unreadText}>
              {unreadTotal > 99 ? '99+' : unreadTotal}
            </Text>
          </View>
        ) : null}
      </TouchableOpacity>
      ) : null}

      {showHearts ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.heartsOverlay,
            {
              opacity: heartsAnim.interpolate({
                inputRange: [0, 0.15, 0.75, 1],
                outputRange: [0, 1, 1, 0],
              }),
            },
          ]}
        >
          {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
            <Animated.Text
              key={index}
              style={[
                styles.heart,
                {
                  left: `${8 + index * 11}%`,
                  fontSize: 16 + (index % 3) * 8,
                  transform: [
                    {
                      translateY: heartsAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [40, -110 - index * 8],
                      }),
                    },
                  ],
                },
              ]}
            >
              {'\u2665'}
            </Animated.Text>
          ))}
        </Animated.View>
      ) : null}

      {!chatUser ? (
      <View style={styles.footer}>
        <View style={styles.footerHeader}>
          <Text style={styles.footerTitle}>People</Text>
          <Text style={styles.footerSync}>
            {lastSynced
              ? `Updated ${lastSynced.toLocaleTimeString()}`
              : 'Syncing…'}
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.peopleRow}
        >
          {orderedUsers.length === 0 ? (
            <Text style={styles.emptyText}>
              No people yet. Invite a friend to sign up.
            </Text>
          ) : (
            orderedUsers.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.personChip, item.is_me && styles.personChipMe]}
                activeOpacity={0.85}
                onPress={() => {
                  if (
                    typeof item.latitude === 'number' &&
                    typeof item.longitude === 'number'
                  ) {
                    focusRegion(item.latitude, item.longitude);
                  }
                }}
              >
                <View
                  style={[styles.personDot, { backgroundColor: item.color }]}
                />
                <View style={styles.personTextWrap}>
                  <Text style={styles.personName} numberOfLines={1}>
                    {item.is_me ? 'You' : item.name}
                  </Text>
                  <Text
                    style={[
                      styles.personStatus,
                      item.is_online && styles.personStatusOnline,
                    ]}
                  >
                    {item.is_online ? 'Online' : 'Offline'}
                  </Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      </View>
      ) : null}

      <Modal
        visible={!!chatUser}
        transparent
        animationType="fade"
        onRequestClose={closeChat}
      >
        <View style={styles.chatOverlay}>
          <Pressable style={styles.chatBackdrop} onPress={closeChat} />
          <KeyboardAvoidingView
            style={styles.chatKeyboard}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.chatPanel}>
              <View style={[styles.chatHeader, styles.chatHeaderFloating]}>
                {chatUser ? (
                  chatUser.avatar_url ? (
                    <Image
                      source={{ uri: chatUser.avatar_url }}
                      style={styles.chatAvatar}
                    />
                  ) : (
                    <View
                      style={[
                        styles.chatAvatar,
                        styles.chatAvatarFallback,
                        { backgroundColor: chatUser.color || '#3B82F6' },
                      ]}
                    >
                      <Text style={styles.chatAvatarText}>
                        {(chatUser.name || '?').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )
                ) : null}
                <View style={styles.chatHeaderText}>
                  <Text style={styles.chatTitle} numberOfLines={1}>
                    {chatUser
                      ? chatUser.is_group
                        ? 'Everyone'
                        : chatUser.is_me
                          ? 'You'
                          : chatUser.name
                      : ''}
                  </Text>
                  <Text style={styles.chatSubtitle}>
                    {chatUser?.is_group
                      ? 'Everyone can see this chat'
                      : chatUser?.is_me
                        ? 'This is you'
                        : 'Direct message'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={closeChat}
                  activeOpacity={0.8}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Text style={styles.chatClose}>Close</Text>
                </TouchableOpacity>
              </View>

              {chatUser?.is_me ? (
                <Text style={styles.chatEmpty}>
                  This is your own marker. Tap another person&apos;s chat icon
                  to message them.
                </Text>
              ) : (
                <>
                  <ScrollView
                    ref={chatScrollRef}
                    style={styles.chatList}
                    contentContainerStyle={styles.chatListContent}
                    onContentSizeChange={() =>
                      chatScrollRef.current?.scrollToEnd({ animated: true })
                    }
                  >
                    {chatMessages.length === 0 ? (
                      <Text style={styles.chatEmpty}>
                        No messages yet. Say hi!
                      </Text>
                    ) : (
                      chatMessages.map((item) => (
                        <TouchableOpacity
                          key={item.id}
                          activeOpacity={0.9}
                          delayLongPress={300}
                          disabled={!item.is_mine}
                          onLongPress={() => confirmMessageActions(item)}
                          style={[
                            styles.chatBubble,
                            item.is_mine
                              ? styles.chatBubbleMine
                              : styles.chatBubbleTheirs,
                          ]}
                        >
                          {chatUser?.is_group && !item.is_mine && item.name ? (
                            <Text
                              style={[
                                styles.chatSender,
                                { color: item.color || '#93C5FD' },
                              ]}
                            >
                              {item.name}
                            </Text>
                          ) : null}
                          <Text style={styles.chatBubbleText}>{item.body}</Text>
                          {item.is_mine ? (
                            <Text
                              style={[
                                styles.chatStatus,
                                item.status === 'failed' &&
                                  styles.chatStatusFailed,
                              ]}
                            >
                              {messageStatusLabel(item)}
                            </Text>
                          ) : null}
                        </TouchableOpacity>
                      ))
                    )}
                  </ScrollView>

                  {chatError ? (
                    <Text style={styles.chatError}>{chatError}</Text>
                  ) : null}

                  {editingId ? (
                    <View style={styles.editBanner}>
                      <Text style={styles.editBannerText}>Editing message</Text>
                      <TouchableOpacity onPress={cancelEdit} activeOpacity={0.8}>
                        <Text style={styles.chatClose}>Cancel</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  <View style={styles.chatInputRow}>
                    <TextInput
                      style={styles.chatInput}
                      value={chatInput}
                      onChangeText={setChatInput}
                      placeholder={
                        editingId ? 'Edit message…' : 'Type a message…'
                      }
                      placeholderTextColor="#64748B"
                      maxLength={500}
                      returnKeyType="send"
                      onSubmitEditing={sendChatMessage}
                    />
                    <TouchableOpacity
                      style={[
                        styles.chatSend,
                        (!chatInput.trim() || chatSending) &&
                          styles.chatSendDisabled,
                      ]}
                      onPress={sendChatMessage}
                      disabled={!chatInput.trim() || chatSending}
                      activeOpacity={0.85}
                    >
                      {chatSending ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <Text style={styles.chatSendText}>
                          {editingId ? 'Save' : 'Send'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <Modal
        visible={inboxOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setInboxOpen(false)}
      >
        <View style={styles.chatOverlay}>
          <Pressable
            style={styles.chatBackdrop}
            onPress={() => setInboxOpen(false)}
          />
          <View style={styles.inboxPanel}>
            <View style={styles.chatHeader}>
              <View style={styles.chatHeaderText}>
                <Text style={styles.chatTitle}>Inbox</Text>
                <Text style={styles.chatSubtitle}>
                  {unreadTotal} unread message{unreadTotal === 1 ? '' : 's'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setInboxOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.chatClose}>Close</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.inboxList}
              contentContainerStyle={styles.inboxListContent}
            >
              <TouchableOpacity
                style={styles.inboxRow}
                onPress={() => {
                  setInboxOpen(false);
                  openChat();
                }}
                activeOpacity={0.8}
              >
                <View
                  style={[
                    styles.inboxAvatar,
                    styles.chatAvatarFallback,
                    { backgroundColor: '#6366F1' },
                  ]}
                >
                  <Text style={styles.chatAvatarText}>E</Text>
                </View>
                <View style={styles.inboxText}>
                  <Text style={styles.inboxName} numberOfLines={1}>
                    Everyone
                  </Text>
                  <Text style={styles.inboxLast} numberOfLines={1}>
                    Public chat · everyone can see
                  </Text>
                </View>
                {unreadPublic > 0 ? (
                  <View style={styles.inboxBadge}>
                    <Text style={styles.unreadText}>{unreadPublic}</Text>
                  </View>
                ) : null}
              </TouchableOpacity>

              {conversations.length === 0 ? (
                <Text style={styles.chatEmpty}>
                  No conversations yet. Tap a person&apos;s chat icon on the map
                  to start one.
                </Text>
              ) : (
                conversations.map((conversation) => (
                  <TouchableOpacity
                    key={conversation.user.id}
                    style={styles.inboxRow}
                    onPress={() => openConversation(conversation)}
                    activeOpacity={0.8}
                  >
                    {conversation.user.avatar_url ? (
                      <Image
                        source={{ uri: conversation.user.avatar_url }}
                        style={styles.inboxAvatar}
                      />
                    ) : (
                      <View
                        style={[
                          styles.inboxAvatar,
                          styles.chatAvatarFallback,
                          {
                            backgroundColor:
                              conversation.user.color || '#3B82F6',
                          },
                        ]}
                      >
                        <Text style={styles.chatAvatarText}>
                          {(conversation.user.name || '?')
                            .charAt(0)
                            .toUpperCase()}
                        </Text>
                      </View>
                    )}

                    <View style={styles.inboxText}>
                      <Text style={styles.inboxName} numberOfLines={1}>
                        {conversation.user.name}
                      </Text>
                      <Text style={styles.inboxLast} numberOfLines={1}>
                        {conversation.is_mine ? 'You: ' : ''}
                        {conversation.last_message}
                      </Text>
                    </View>

                    {conversation.unread > 0 ? (
                      <View style={styles.inboxBadge}>
                        <Text style={styles.unreadText}>
                          {conversation.unread}
                        </Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <View style={styles.chatOverlay}>
          <Pressable
            style={styles.chatBackdrop}
            onPress={() => setSettingsOpen(false)}
          />
          <KeyboardAvoidingView
            style={styles.chatKeyboard}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={[styles.chatPanel, styles.settingsPanel]}>
              <View style={styles.chatHeader}>
                <View style={styles.chatHeaderText}>
                  <Text style={styles.chatTitle}>Settings</Text>
                  <Text style={styles.chatSubtitle}>Profile photo & PIN</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setSettingsOpen(false)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.chatClose}>Close</Text>
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.settingsScroll}
                contentContainerStyle={styles.settingsBody}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.settingsAvatarRow}>
                  <TouchableOpacity
                    onPress={changeAvatar}
                    disabled={avatarSaving}
                    activeOpacity={0.85}
                  >
                    {user.avatar_url ? (
                      <Image
                        source={{ uri: user.avatar_url }}
                        style={styles.settingsAvatar}
                      />
                    ) : (
                      <View
                        style={[
                          styles.settingsAvatar,
                          styles.chatAvatarFallback,
                          { backgroundColor: user.color || '#3B82F6' },
                        ]}
                      >
                        <Text style={styles.chatAvatarText}>
                          {(user.name || '?').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                  <View style={styles.settingsAvatarText}>
                    <Text style={styles.label}>Profile photo</Text>
                    <TouchableOpacity
                      onPress={changeAvatar}
                      disabled={avatarSaving}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.changePhotoText}>
                        {avatarSaving ? 'Uploading…' : 'Change photo'}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.avatarHint}>JPG or PNG, up to 2 MB</Text>
                  </View>
                </View>

                <Text style={styles.label}>Current PIN</Text>
                <TextInput
                  style={styles.settingsInput}
                  value={oldPin}
                  onChangeText={(text) =>
                    setOldPin(text.replace(/[^0-9]/g, ''))
                  }
                  placeholder="••••"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  maxLength={4}
                  secureTextEntry
                />

                <Text style={[styles.label, styles.settingsLabelSpacing]}>
                  New PIN
                </Text>
                <TextInput
                  style={styles.settingsInput}
                  value={newPin}
                  onChangeText={(text) =>
                    setNewPin(text.replace(/[^0-9]/g, ''))
                  }
                  placeholder="••••"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  maxLength={4}
                  secureTextEntry
                />

                {pinError ? (
                  <Text style={styles.chatError}>{pinError}</Text>
                ) : null}
                {pinMessage ? (
                  <Text style={styles.pinSuccess}>{pinMessage}</Text>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.settingsSave,
                    pinSaving && styles.chatSendDisabled,
                  ]}
                  onPress={changePin}
                  disabled={pinSaving}
                  activeOpacity={0.85}
                >
                  {pinSaving ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.chatSendText}>Update PIN</Text>
                  )}
                </TouchableOpacity>

                <View style={styles.settingsDivider} />
                <Text style={styles.label}>App updates</Text>
                <TouchableOpacity
                  style={[
                    styles.settingsSave,
                    updateBusy && styles.chatSendDisabled,
                  ]}
                  onPress={handleCheckUpdates}
                  disabled={updateBusy}
                  activeOpacity={0.85}
                >
                  {updateBusy ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.chatSendText}>Check for updates</Text>
                  )}
                </TouchableOpacity>
                {updateMessage ? (
                  <Text style={styles.updateHint}>{updateMessage}</Text>
                ) : null}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1220',
  },
  map: {
    ...StyleSheet.absoluteFillObject,
  },
  headerSafe: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 40 : 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(11, 18, 32, 0.92)',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.18)',
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  headerMetaText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  logoutButton: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    marginLeft: 12,
  },
  logoutText: {
    color: '#F87171',
    fontSize: 13,
    fontWeight: '700',
  },
  banner: {
    backgroundColor: 'rgba(127, 29, 29, 0.92)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.4)',
  },
  bannerText: {
    color: '#FECACA',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  locating: {
    position: 'absolute',
    alignSelf: 'center',
    top: '46%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(11, 18, 32, 0.9)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
  },
  locatingText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 10,
  },
  recenterButton: {
    position: 'absolute',
    right: 16,
    bottom: 176,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#111C33',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  recenterText: {
    color: '#60A5FA',
    fontSize: 24,
    fontWeight: '700',
    marginTop: -2,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(11, 18, 32, 0.96)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.18)',
    paddingTop: 14,
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
  },
  footerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  footerTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
  },
  footerSync: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
  },
  peopleRow: {
    paddingHorizontal: 16,
    paddingRight: 24,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 13,
    paddingVertical: 8,
  },
  personChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111C33',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 10,
    minWidth: 128,
  },
  personChipMe: {
    borderColor: 'rgba(59, 130, 246, 0.6)',
    backgroundColor: '#13223F',
  },
  personDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 10,
  },
  personTextWrap: {
    flexShrink: 1,
  },
  personName: {
    color: '#F1F5F9',
    fontSize: 13,
    fontWeight: '700',
    maxWidth: 120,
  },
  personStatus: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  personStatusOnline: {
    color: '#4ADE80',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileButton: {
    marginLeft: 8,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(96, 165, 250, 0.85)',
    overflow: 'hidden',
  },
  profileImage: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  inboxButton: {
    position: 'absolute',
    right: 16,
    bottom: 236,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#111C33',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  chatIcon: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxChatBubble: {
    width: 26,
    height: 19,
    borderRadius: 6,
    backgroundColor: '#60A5FA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxChatDot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#111C33',
    marginHorizontal: 1.5,
  },
  inboxChatTail: {
    position: 'absolute',
    bottom: 0,
    left: 5,
    width: 8,
    height: 8,
    backgroundColor: '#60A5FA',
    transform: [{ rotate: '45deg' }],
    borderBottomRightRadius: 2,
  },
  unreadBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#22C55E',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 2,
    borderColor: '#0B1220',
  },
  unreadText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  heartsOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '30%',
    height: 220,
    zIndex: 5,
  },
  heart: {
    position: 'absolute',
    bottom: 0,
    color: '#F472B6',
    fontWeight: '800',
  },
  chatAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 10,
    backgroundColor: '#1E293B',
    borderWidth: 2,
    borderColor: '#1E293B',
  },
  chatAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatAvatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  chatOverlay: {
    flex: 1,
  },
  chatBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  chatKeyboard: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  chatPanel: {
    flex: 1,
    backgroundColor: 'transparent',
    paddingTop: Platform.OS === 'ios' ? 56 : 44,
  },
  chatHeaderFloating: {
    marginHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    borderBottomWidth: 0,
    backgroundColor: 'rgba(2, 6, 23, 0.5)',
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  chatHeaderText: {
    flex: 1,
    marginRight: 12,
  },
  chatTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
  },
  chatSubtitle: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  chatClose: {
    color: '#60A5FA',
    fontSize: 13,
    fontWeight: '700',
  },
  chatList: {
    flex: 1,
    paddingHorizontal: 12,
  },
  chatListContent: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    paddingVertical: 10,
  },
  chatEmpty: {
    color: '#CBD5E1',
    fontSize: 13,
    paddingHorizontal: 16,
    paddingVertical: 18,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  chatBubble: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
    maxWidth: '82%',
  },
  chatBubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: 'rgba(37, 99, 235, 0.82)',
    borderBottomRightRadius: 4,
  },
  chatBubbleTheirs: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderBottomLeftRadius: 4,
  },
  chatBubbleText: {
    color: '#F8FAFC',
    fontSize: 14,
    lineHeight: 19,
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  chatSender: {
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 3,
  },
  chatStatus: {
    color: 'rgba(226, 232, 240, 0.75)',
    fontSize: 9,
    fontWeight: '600',
    marginTop: 3,
    textAlign: 'right',
  },
  chatStatusFailed: {
    color: '#FCA5A5',
  },
  editBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
  },
  editBannerText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  chatError: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 16,
    paddingBottom: 6,
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  chatInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginHorizontal: 12,
    marginBottom: 10,
    backgroundColor: 'rgba(2, 6, 23, 0.66)',
    borderRadius: 16,
    borderTopWidth: 0,
  },
  chatInput: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    color: '#F8FAFC',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginRight: 8,
  },
  chatSend: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minWidth: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatSendDisabled: {
    opacity: 0.5,
  },
  chatSendText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  inboxPanel: {
    marginTop: Platform.OS === 'ios' ? 72 : 64,
    marginHorizontal: 14,
    backgroundColor: '#0F172A',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
    maxHeight: '62%',
  },
  inboxList: {
    maxHeight: 360,
  },
  inboxListContent: {
    paddingVertical: 8,
  },
  inboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  inboxAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 12,
    backgroundColor: '#1E293B',
  },
  inboxText: {
    flex: 1,
    marginRight: 10,
  },
  inboxName: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  inboxLast: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 3,
  },
  inboxBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#22C55E',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  settingsPanel: {
    maxHeight: '80%',
  },
  settingsScroll: {
    flexShrink: 1,
  },
  settingsBody: {
    padding: 16,
  },
  settingsInput: {
    backgroundColor: '#0B1220',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    color: '#F8FAFC',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  label: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  settingsLabelSpacing: {
    marginTop: 14,
  },
  settingsAvatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  settingsAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginRight: 14,
    backgroundColor: '#1E293B',
    borderWidth: 2,
    borderColor: 'rgba(96, 165, 250, 0.85)',
  },
  settingsAvatarText: {
    flex: 1,
  },
  changePhotoText: {
    color: '#60A5FA',
    fontSize: 13,
    fontWeight: '700',
  },
  avatarHint: {
    color: '#64748B',
    fontSize: 11,
    marginTop: 4,
  },
  pinSuccess: {
    color: '#4ADE80',
    fontSize: 12,
    marginTop: 10,
  },
  settingsSave: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  settingsDivider: {
    height: 1,
    backgroundColor: '#1E293B',
    marginTop: 26,
    marginBottom: 18,
  },
  updateHint: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
  },
});
