import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { ENDPOINTS, STORAGE_KEYS } from '../config/api';

export const BACKGROUND_LOCATION_TASK = 'myhero-background-location';

export const LOCATION_UPDATE_INTERVAL_MS = 60000;

if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
  TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error) return;

    const locations = data?.locations;
    if (!Array.isArray(locations) || locations.length === 0) return;

    const token = await AsyncStorage.getItem(STORAGE_KEYS.token).catch(
      () => null
    );
    if (!token) return;

    const latest = locations[locations.length - 1];
    const { latitude, longitude } = latest.coords;
    if (typeof latitude !== 'number' || typeof longitude !== 'number') return;

    try {
      await fetch(ENDPOINTS.updateLocation, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json', 'ngrok-skip-browser-warning': 'true',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ latitude, longitude }),
      });
    } catch {
      // Offline: the next scheduled update will retry.
    }
  });
}

export async function startBackgroundLocation() {
  const foreground = await Location.getForegroundPermissionsAsync();
  if (foreground.status !== 'granted') return 'foreground-denied';

  let background = await Location.getBackgroundPermissionsAsync();
  if (background.status !== 'granted') {
    background = await Location.requestBackgroundPermissionsAsync();
  }
  if (background.status !== 'granted') return 'background-denied';

  const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(
    BACKGROUND_LOCATION_TASK
  ).catch(() => false);

  if (alreadyStarted) return 'started';

  try {
    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: LOCATION_UPDATE_INTERVAL_MS,
      distanceInterval: 0,
      deferredUpdatesInterval: LOCATION_UPDATE_INTERVAL_MS,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'MyHero is sharing your location',
        notificationBody: 'Keeping you on the live map, even with the app closed.',
        notificationColor: '#3B82F6',
        killServiceOnDestroy: false,
      },
    });
    return 'started';
  } catch {
    return 'error';
  }
}

export async function stopBackgroundLocation() {
  const started = await Location.hasStartedLocationUpdatesAsync(
    BACKGROUND_LOCATION_TASK
  ).catch(() => false);

  if (started) {
    await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(
      () => {}
    );
  }
}
