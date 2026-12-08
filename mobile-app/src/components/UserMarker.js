import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AnimatedRegion, MarkerAnimated } from 'react-native-maps';

const ANIMATION_DURATION = 900;

export default function UserMarker({ user }) {
  const hasCoords =
    typeof user.latitude === 'number' && typeof user.longitude === 'number';

  const [coordinate] = useState(
    () =>
      new AnimatedRegion({
        latitude: hasCoords ? user.latitude : 0,
        longitude: hasCoords ? user.longitude : 0,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      })
  );

  useEffect(() => {
    if (!hasCoords) return;

    coordinate
      .timing({
        latitude: user.latitude,
        longitude: user.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
        duration: ANIMATION_DURATION,
        useNativeDriver: false,
      })
      .start();
  }, [coordinate, hasCoords, user.latitude, user.longitude]);

  if (!hasCoords) return null;

  const isOnline = user.status === 'online' || user.is_online === true;
  const label = user.is_me ? 'You' : user.name;

  return (
    <MarkerAnimated
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 1 }}
      zIndex={user.is_me ? 10 : 1}
      tracksViewChanges
    >
      <View style={styles.container}>
        <View
          style={[
            styles.bubble,
            {
              backgroundColor: user.color,
              borderColor: user.is_me ? '#FFFFFF' : 'rgba(255, 255, 255, 0.75)',
              borderWidth: user.is_me ? 3 : 2,
            },
          ]}
        >
          <Text style={styles.name} numberOfLines={1}>
            {label}
          </Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isOnline ? '#22C55E' : '#CBD5E1' },
              ]}
            />
            <Text style={styles.status}>{isOnline ? 'Online' : 'Offline'}</Text>
          </View>
        </View>

        <View style={[styles.tail, { borderTopColor: user.color }]} />
        <View style={[styles.baseDot, { backgroundColor: user.color }]} />
      </View>
    </MarkerAnimated>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingBottom: 2,
  },
  bubble: {
    minWidth: 84,
    maxWidth: 160,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  name: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 5,
  },
  status: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontSize: 10,
    fontWeight: '600',
  },
  tail: {
    width: 0,
    height: 0,
    marginTop: -1,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  baseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: -3,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
