import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

export default function IntroScreen({ onFinish }) {
  const [fade] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(0.9));
  const [contentFade] = useState(() => new Animated.Value(0));
  const [contentShift] = useState(() => new Animated.Value(16));
  const finishedRef = useRef(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    Animated.timing(fade, {
      toValue: 0,
      duration: 420,
      easing: Easing.in(Easing.ease),
      useNativeDriver: true,
    }).start(() => {
      if (onFinish) onFinish();
    });
  }, [fade, onFinish]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 550,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 6,
        tension: 60,
        useNativeDriver: true,
      }),
      Animated.timing(contentFade, {
        toValue: 1,
        duration: 650,
        delay: 280,
        useNativeDriver: true,
      }),
      Animated.timing(contentShift, {
        toValue: 0,
        duration: 650,
        delay: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(finish, 3800);
    return () => clearTimeout(timer);
  }, [contentFade, contentShift, fade, finish, scale]);

  return (
    <TouchableWithoutFeedback onPress={finish}>
      <Animated.View style={[styles.container, { opacity: fade }]}>
        <StatusBar style="light" />

        <View style={styles.glowOuter} />
        <View style={styles.glowInner} />

        <Animated.View style={{ transform: [{ scale }] }}>
          <Image
            source={require('../../assets/logo.png')}
            style={styles.logo}
          />
        </Animated.View>

        <Text style={styles.title}>MyHero</Text>
        <Text style={styles.tagline}>Live location · shared map</Text>

        <Animated.View
          style={[
            styles.credits,
            {
              opacity: contentFade,
              transform: [{ translateY: contentShift }],
            },
          ]}
        >
          <Text style={styles.creditLabel}>CREATED BY</Text>
          <Text style={styles.creator}>Jeffrey A. Oderio</Text>

          <View style={styles.divider} />

          <Text style={styles.dedication}>
            Inspired by my first love,{' '}
            <Text style={styles.dedicationName}>Rozell S.</Text>
          </Text>
        </Animated.View>

        <Text style={styles.hint}>Tap to continue</Text>
      </Animated.View>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B1220',
    paddingHorizontal: 32,
  },
  glowOuter: {
    position: 'absolute',
    top: '18%',
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: 'rgba(59, 130, 246, 0.10)',
  },
  glowInner: {
    position: 'absolute',
    top: '26%',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(139, 92, 246, 0.14)',
  },
  logo: {
    width: 132,
    height: 132,
    borderRadius: 30,
  },
  title: {
    marginTop: 26,
    color: '#FFFFFF',
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: 1,
  },
  tagline: {
    marginTop: 8,
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.4,
  },
  credits: {
    marginTop: 44,
    alignItems: 'center',
  },
  creditLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 3,
  },
  creator: {
    marginTop: 6,
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  divider: {
    width: 42,
    height: 3,
    borderRadius: 2,
    marginVertical: 18,
    backgroundColor: '#3B82F6',
  },
  dedication: {
    color: '#CBD5E1',
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
  },
  dedicationName: {
    color: '#F472B6',
    fontWeight: '700',
  },
  hint: {
    position: 'absolute',
    bottom: 46,
    color: '#475569',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
});
