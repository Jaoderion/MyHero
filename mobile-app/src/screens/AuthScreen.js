import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { API_BASE_URL, ENDPOINTS, STORAGE_KEYS } from '../config/api';
import { avatarFilePart, postMultipart } from '../utils/multipart';

export default function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [license, setLicense] = useState('');
  const [avatar, setAvatar] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isRegister = mode === 'register';

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEYS.lastName)
      .then((saved) => {
        if (saved) setName((current) => current || saved);
      })
      .catch(() => {});
  }, []);

  const switchMode = (next) => {
    if (next === mode) return;
    setMode(next);
    setError('');
  };

  const pickAvatar = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (permission.status !== 'granted') {
        setError('Allow photo access to choose a profile photo.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });

      if (!result.canceled && result.assets?.length) {
        setAvatar(result.assets[0]);
        setError('');
      }
    } catch {
      setError('Could not open the photo library.');
    }
  };

  const submit = async () => {
    if (loading) return;

    const cleanName = name.trim();
    const cleanPin = pin.trim();
    const cleanLicense = license.trim();

    setError('');

    if (isRegister && cleanName.length < 2) {
      setError('Enter your name (at least 2 characters).');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setError('PIN must be exactly 4 digits.');
      return;
    }
    if (isRegister && !cleanLicense) {
      setError('Enter the license code to create an account.');
      return;
    }

    setLoading(true);

    try {
      let data;

      if (isRegister) {
        const form = new FormData();
        form.append('name', cleanName);
        form.append('pin', cleanPin);
        form.append('license_code', cleanLicense);

        if (avatar?.uri) {
          form.append('avatar', avatarFilePart(avatar));
        }

        const result = await postMultipart(ENDPOINTS.register, form);
        data = result.data;

        if (!result.ok || !data || !data.success) {
          throw new Error(
            data?.message || `Request failed (${result.status}).`
          );
        }
      } else {
        const response = await fetch(ENDPOINTS.login, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({ pin: cleanPin }),
        });

        data = await response.json().catch(() => null);

        if (!response.ok || !data || !data.success) {
          throw new Error(
            data?.message || `Request failed (${response.status}).`
          );
        }
      }

      await onAuth({ token: data.token, user: data.user });
    } catch (err) {
      setError(
        err.message === 'Network request failed'
          ? `Cannot reach the server at ${API_BASE_URL}. Check that the backend is running and API_BASE_URL is correct.`
          : err.message
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>M</Text>
          </View>
          <Text style={styles.title}>MyHero</Text>
          <Text style={styles.subtitle}>
            Share your location with your circle, live.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.tabs}>
            <TouchableOpacity
              style={[styles.tab, !isRegister && styles.tabActive]}
              onPress={() => switchMode('login')}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabText, !isRegister && styles.tabTextActive]}>
                Sign in
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tab, isRegister && styles.tabActive]}
              onPress={() => switchMode('register')}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabText, isRegister && styles.tabTextActive]}>
                Create account
              </Text>
            </TouchableOpacity>
          </View>

          {isRegister ? (
            <View style={styles.avatarRow}>
              <TouchableOpacity
                style={styles.avatarButton}
                onPress={pickAvatar}
                activeOpacity={0.85}
              >
                {avatar?.uri ? (
                  <Image source={{ uri: avatar.uri }} style={styles.avatarImage} />
                ) : (
                  <Text style={styles.avatarPlaceholder}>Photo</Text>
                )}
              </TouchableOpacity>
              <View style={styles.avatarText}>
                <Text style={styles.avatarTitle}>Profile photo</Text>
                <Text style={styles.avatarHint}>
                  {avatar ? 'Tap to change' : 'Tap to choose an image (optional)'}
                </Text>
              </View>
            </View>
          ) : null}

          {isRegister ? (
            <View style={styles.field}>
              <Text style={styles.label}>Name</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Your name"
                placeholderTextColor="#64748B"
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>{isRegister ? '4-digit PIN' : 'PIN'}</Text>
            <TextInput
              style={styles.input}
              value={pin}
              onChangeText={(text) => setPin(text.replace(/[^0-9]/g, ''))}
              placeholder="••••"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              maxLength={4}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType={isRegister ? 'next' : 'done'}
              onSubmitEditing={isRegister ? undefined : submit}
            />
          </View>

          {isRegister ? (
            <View style={styles.field}>
              <Text style={styles.label}>License code</Text>
              <TextInput
                style={styles.input}
                value={license}
                onChangeText={(text) =>
                  setLicense(text.replace(/[^0-9]/g, ''))
                }
                placeholder="Enter license code"
                placeholderTextColor="#64748B"
                keyboardType="number-pad"
                maxLength={6}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={submit}
              />
              <Text style={styles.fieldHint}>
                A license code is required to create an account.
              </Text>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.primaryButton, loading && styles.primaryButtonDisabled]}
            onPress={submit}
            activeOpacity={0.85}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {isRegister ? 'Create my account' : 'Sign in'}
              </Text>
            )}
          </TouchableOpacity>

          <Text style={styles.hint}>
            {isRegister
              ? 'Already have an account? Tap “Sign in” above.'
              : 'New here? Tap “Create account” above.'}
          </Text>
        </View>

        <Text style={styles.server}>Server: {API_BASE_URL}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: '#0B1220',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
  },
  brand: {
    alignItems: 'center',
    marginBottom: 28,
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#3B82F6',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 15,
    marginTop: 8,
    textAlign: 'center',
  },
  card: {
    backgroundColor: '#111C33',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#0B1220',
    borderRadius: 14,
    padding: 4,
    marginBottom: 22,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: '#1E293B',
  },
  tabText: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '700',
  },
  tabTextActive: {
    color: '#F8FAFC',
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  avatarButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#0B1220',
    borderWidth: 2,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 64,
    height: 64,
  },
  avatarPlaceholder: {
    color: '#60A5FA',
    fontSize: 12,
    fontWeight: '700',
  },
  avatarText: {
    flex: 1,
    marginLeft: 14,
  },
  avatarTitle: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  avatarHint: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 4,
  },
  field: {
    marginBottom: 16,
  },
  label: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#0B1220',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    color: '#F8FAFC',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  fieldHint: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 8,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: 'rgba(239, 68, 68, 0.4)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 18,
  },
  primaryButton: {
    backgroundColor: '#3B82F6',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  primaryButtonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  hint: {
    color: '#64748B',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 16,
  },
  server: {
    color: '#475569',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 24,
  },
});
