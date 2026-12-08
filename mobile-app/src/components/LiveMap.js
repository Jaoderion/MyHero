import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { WebView } from 'react-native-webview';

import { API_BASE_URL } from '../config/api';

function buildHtml(initialRegion) {
  const lat = Number(initialRegion?.latitude) || 20.5937;
  const lng = Number(initialRegion?.longitude) || 78.9629;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="${API_BASE_URL}/vendor/leaflet/leaflet.css" />
  <style>
    html, body, #map {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      background: #dfe6ee;
    }
    .leaflet-container {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .myhero-icon {
      background: transparent;
      border: none;
      overflow: visible;
    }
    .pin-circle {
      position: relative;
      width: 52px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .ring {
      width: 48px;
      height: 48px;
      border-radius: 24px;
      border: 3px solid #3B82F6;
      background: #1e293b;
      overflow: hidden;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
      box-sizing: border-box;
    }
    .ring .avatar {
      width: 100%;
      height: 100%;
      display: block;
      object-fit: cover;
      border: none;
      border-radius: 0;
      margin: 0;
      box-shadow: none;
      box-sizing: border-box;
    }
    .ring .avatar-fallback {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
      color: #ffffff;
      font-weight: 800;
      font-size: 20px;
    }
    .online-dot {
      position: absolute;
      top: -2px;
      right: 0;
      width: 14px;
      height: 14px;
      border-radius: 7px;
      border: 2px solid #ffffff;
      box-sizing: border-box;
    }
    .online-dot.on { background: #22c55e; }
    .online-dot.off { background: #cbd5e1; }
    .point-tail {
      width: 0;
      height: 0;
      border-left: 7px solid transparent;
      border-right: 7px solid transparent;
      border-top: 9px solid #3B82F6;
      margin-top: -1px;
    }
    .leaflet-control-attribution { font-size: 9px; }
    .meetup-icon { background: transparent; border: none; }
    .meetup-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      transform: translate(-50%, -100%);
      white-space: nowrap;
    }
    .meetup-flag {
      width: 34px;
      height: 34px;
      border-radius: 17px;
      background: #EF4444;
      color: #ffffff;
      font-size: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2px solid #ffffff;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.4);
    }
    .meetup-label {
      margin-top: 3px;
      background: #EF4444;
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 10px;
      max-width: 160px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="${API_BASE_URL}/vendor/leaflet/leaflet.js"></script>
  <script>
    (function () {
      var map = L.map('map', {
        zoomControl: false,
        attributionControl: true,
        preferCanvas: true
      }).setView([${lat}, ${lng}], 15);

      L.tileLayer('${API_BASE_URL}/api/tile.php?z={z}&x={x}&y={y}', {
        minZoom: 2,
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
      }).addTo(map);

      var pins = {};
      var frames = {};

      function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
          return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
          }[c];
        });
      }

      function pinIcon(user) {
        var online = user.is_online === true || user.status === 'online';
        var color = user.color || '#3B82F6';
        var name = user.is_me ? 'You' : (user.name || 'User');
        var initial = escapeHtml(name.charAt(0).toUpperCase());

        var avatar = user.avatar_url
          ? '<img class="avatar" src="' + escapeHtml(user.avatar_url) + '" />'
          : '<div class="avatar-fallback" style="background:' + color + '">' + initial + '</div>';

        var html =
          '<div class="pin-circle">' +
            '<div class="ring" style="border-color:' + color + '">' + avatar + '</div>' +
            '<span class="online-dot ' + (online ? 'on' : 'off') + '"></span>' +
            '<div class="point-tail" style="border-top-color:' + color + '"></div>' +
          '</div>';

        return L.divIcon({
          html: html,
          className: 'myhero-icon',
          iconSize: [52, 68],
          iconAnchor: [26, 68]
        });
      }

      function markerSignature(user) {
        return [
          user.is_me ? 'me' : 'user',
          user.name || '',
          user.color || '',
          user.avatar_url || '',
          user.is_online === true || user.status === 'online' ? 'online' : 'offline'
        ].join('|');
      }

      function animateTo(marker, lat, lng) {
        var id = marker.__myheroId;
        if (frames[id]) {
          cancelAnimationFrame(frames[id]);
        }

        var from = marker.getLatLng();
        var start = null;
        var duration = 900;

        function step(timestamp) {
          if (start === null) start = timestamp;
          var k = Math.min(1, (timestamp - start) / duration);
          var ease = k < 0.5 ? 2 * k * k : -1 + (4 - 2 * k) * k;

          marker.setLatLng([
            from.lat + (lat - from.lat) * ease,
            from.lng + (lng - from.lng) * ease
          ]);

          if (k < 1) {
            frames[id] = requestAnimationFrame(step);
          }
        }

        frames[id] = requestAnimationFrame(step);
      }

      window.myheroUpdate = function (list) {
        var seen = {};

        (list || []).forEach(function (user) {
          if (typeof user.latitude !== 'number' || typeof user.longitude !== 'number') {
            return;
          }

          var key = String(user.id);
          seen[key] = true;

          var signature = markerSignature(user);
          var marker = pins[key];

          if (!marker) {
            marker = L.marker([user.latitude, user.longitude], {
              icon: pinIcon(user),
              zIndexOffset: user.is_me ? 1000 : 0
            }).addTo(map);
            marker.__myheroId = key;
            marker.__myheroSignature = signature;
            marker.on('click', function (e) {
              L.DomEvent.stopPropagation(e);
              if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(
                  JSON.stringify({ type: 'pin', id: key })
                );
              }
            });
            pins[key] = marker;
          } else {
            if (marker.__myheroSignature !== signature) {
              marker.setIcon(pinIcon(user));
              marker.__myheroSignature = signature;
            }
            animateTo(marker, user.latitude, user.longitude);
          }
        });

        Object.keys(pins).forEach(function (key) {
          if (!seen[key]) {
            map.removeLayer(pins[key]);
            delete pins[key];
          }
        });
      };

      window.myheroFocus = function (lat, lng) {
        var zoom = Math.max(map.getZoom(), 16);
        map.flyTo([lat, lng], zoom, { duration: 0.7 });
      };

      window.myheroInvalidate = function () {
        setTimeout(function () { map.invalidateSize(); }, 120);
      };

      var meetupMarker = null;

      window.myheroSetMeetup = function (m) {
        if (!m || typeof m.latitude !== 'number' || typeof m.longitude !== 'number') {
          if (meetupMarker) {
            map.removeLayer(meetupMarker);
            meetupMarker = null;
          }
          return;
        }

        var label = escapeHtml(m.label || 'Meet-up point');
        var html =
          '<div class="meetup-wrap">' +
            '<div class="meetup-flag">\uD83D\uDCCD</div>' +
            '<div class="meetup-label">' + label + '</div>' +
          '</div>';
        var icon = L.divIcon({
          html: html,
          className: 'meetup-icon',
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });

        if (!meetupMarker) {
          meetupMarker = L.marker([m.latitude, m.longitude], {
            icon: icon,
            zIndexOffset: 2000
          }).addTo(map);
          meetupMarker.on('click', function (e) {
            L.DomEvent.stopPropagation(e);
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(
                JSON.stringify({ type: 'meetupTap' })
              );
            }
          });
        } else {
          meetupMarker.setLatLng([m.latitude, m.longitude]);
          meetupMarker.setIcon(icon);
        }
      };

      map.on('click', function (e) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(
            JSON.stringify({
              type: 'mapTap',
              latitude: e.latlng.lat,
              longitude: e.latlng.lng
            })
          );
        }
      });

      setTimeout(function () {
        map.invalidateSize();
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage('ready');
        }
      }, 60);
    })();
  </script>
</body>
</html>`;
}

const LiveMap = forwardRef(function LiveMap(
  { markers, initialRegion, style, onMarkerPress, meetup, onMapTap, onMeetupPress },
  ref
) {
  const webRef = useRef(null);
  const readyRef = useRef(false);
  const queueRef = useRef([]);
  const markersRef = useRef(markers || []);
  const meetupRef = useRef(meetup || null);

  const [html] = useState(() => buildHtml(initialRegion));
  const source = useMemo(
    () => ({ html, baseUrl: API_BASE_URL }),
    [html]
  );

  useEffect(() => {
    markersRef.current = markers || [];
  }, [markers]);

  useEffect(() => {
    meetupRef.current = meetup || null;
  }, [meetup]);

  const run = useCallback((js) => {
    if (readyRef.current && webRef.current) {
      webRef.current.injectJavaScript(js);
    } else {
      queueRef.current.push(js);
    }
  }, []);

  const markersScript = useMemo(
    () =>
      `window.myheroUpdate && window.myheroUpdate(${JSON.stringify(
        markers || []
      )}); true;`,
    [markers]
  );

  const meetupScript = useMemo(
    () =>
      `window.myheroSetMeetup && window.myheroSetMeetup(${JSON.stringify(
        meetup || null
      )}); true;`,
    [meetup]
  );

  useImperativeHandle(
    ref,
    () => ({
      focus(latitude, longitude) {
        run(
          `window.myheroFocus && window.myheroFocus(${Number(latitude)}, ${Number(
            longitude
          )}); true;`
        );
      },
      invalidate() {
        run('window.myheroInvalidate && window.myheroInvalidate(); true;');
      },
    }),
    [run]
  );

  useEffect(() => {
    run(markersScript);
  }, [markersScript, run]);

  useEffect(() => {
    run(meetupScript);
  }, [meetupScript, run]);

  const handleMessage = (event) => {
    const raw = event.nativeEvent.data;

    if (raw !== 'ready') {
      try {
        const payload = JSON.parse(raw);
        if (payload?.type === 'pin' && onMarkerPress) {
          onMarkerPress(String(payload.id));
        } else if (payload?.type === 'mapTap' && onMapTap) {
          onMapTap(payload.latitude, payload.longitude);
        } else if (payload?.type === 'meetupTap' && onMeetupPress) {
          onMeetupPress();
        }
      } catch {
        // Ignore non-JSON messages.
      }
      return;
    }

    readyRef.current = true;
    const pending = queueRef.current;
    queueRef.current = [];

    pending.forEach((js) => {
      if (webRef.current) webRef.current.injectJavaScript(js);
    });

    if (webRef.current) {
      webRef.current.injectJavaScript(
        `window.myheroUpdate && window.myheroUpdate(${JSON.stringify(
          markersRef.current
        )}); true;`
      );
      webRef.current.injectJavaScript(
        `window.myheroSetMeetup && window.myheroSetMeetup(${JSON.stringify(
          meetupRef.current
        )}); true;`
      );
    }
  };

  return (
    <WebView
      ref={webRef}
      source={source}
      style={style}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      mixedContentMode="always"
      setSupportMultipleWindows={false}
      onLoadStart={() => {
        readyRef.current = false;
      }}
      onMessage={handleMessage}
      androidLayerType="hardware"
    />
  );
});

export default LiveMap;
