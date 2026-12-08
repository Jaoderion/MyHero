/**
 * Multipart POST helper.
 *
 * Expo SDK 58 replaces the global `fetch` with `expo/fetch`, which cannot
 * serialise React Native's FormData file parts (`{ uri, name, type }`) and
 * throws "Unsupported FormData implementation". XMLHttpRequest still supports
 * them natively, so all file uploads go through here.
 */
export function postMultipart(url, formData, { token } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    xhr.open('POST', url);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('ngrok-skip-browser-warning', 'true');

    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.onload = () => {
      let data = null;

      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }

      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        data,
      });
    };

    xhr.onerror = () => reject(new Error('Network request failed'));
    xhr.ontimeout = () => reject(new Error('Request timed out'));

    xhr.send(formData);
  });
}

export function avatarFilePart(asset) {
  const uri = asset.uri;
  const rawName = asset.fileName || uri.split('/').pop() || 'avatar.jpg';
  const rawExt = (rawName.split('.').pop() || 'jpg').toLowerCase();
  const ext = ['jpg', 'jpeg', 'png', 'webp'].includes(rawExt) ? rawExt : 'jpg';
  const type =
    asset.mimeType ||
    (ext === 'png'
      ? 'image/png'
      : ext === 'webp'
        ? 'image/webp'
        : 'image/jpeg');

  return { uri, name: `avatar.${ext}`, type };
}
