import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';

import AuthScreen from './src/screens/AuthScreen';
import MapScreen from './src/screens/MapScreen';
import IntroScreen from './src/components/IntroScreen';
import { STORAGE_KEYS } from './src/config/api';
import { stopBackgroundLocation } from './src/tasks/backgroundLocation';

export default function App() {
  const [showIntro, setShowIntro] = useState(true);
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState(null);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const entries = await AsyncStorage.multiGet([STORAGE_KEYS.token, STORAGE_KEYS.user]);
        const token = entries[0][1];
        const rawUser = entries[1][1];
        const user = rawUser ? JSON.parse(rawUser) : null;

        if (active && token && user) {
          setSession({ token, user });
        }
      } catch {
        // Corrupt or missing session: fall through to the auth screen.
      } finally {
        if (active) setBooting(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleAuth = useCallback(async ({ token, user }) => {
    setSession({ token, user });
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.token, token],
      [STORAGE_KEYS.user, JSON.stringify(user)],
      [STORAGE_KEYS.lastName, user.name || ''],
    ]);
  }, []);

  const handleLogout = useCallback(async () => {
    setSession(null);
    await stopBackgroundLocation();
    await AsyncStorage.multiRemove([STORAGE_KEYS.token, STORAGE_KEYS.user]);
  }, []);

  const handleUserUpdate = useCallback(async (nextUser) => {
    setSession((prev) => (prev ? { ...prev, user: nextUser } : prev));
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.user, JSON.stringify(nextUser));
    } catch {
      // Persisting the updated profile is best-effort.
    }
  }, []);

  const handleIntroFinish = useCallback(() => {
    setShowIntro(false);
  }, []);

  if (showIntro) {
    return <IntroScreen onFinish={handleIntroFinish} />;
  }

  if (booting) {
    return (
      <View style={styles.boot}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#3B82F6" />
        <Text style={styles.bootText}>Loading MyHero…</Text>
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      {session ? (
        <MapScreen
          token={session.token}
          user={session.user}
          onLogout={handleLogout}
          onUserUpdate={handleUserUpdate}
        />
      ) : (
        <AuthScreen onAuth={handleAuth} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B1220',
  },
  bootText: {
    marginTop: 14,
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '600',
  },
});
