/**
 * ---------------------------------------------------------------------------
 * Switch between local XAMPP testing and Hostinger production here.
 * ---------------------------------------------------------------------------
 * XAMPP:    put the backend-api folder inside htdocs, then use the LAN IP of
 *           your computer (NOT localhost) so a physical phone can reach it:
 *           http://192.168.1.50/backend-api
 *
 * Hostinger: upload the contents of backend-api into public_html, then use:
 *           https://yourdomain.com
 *
 * Android emulator can reach the host machine through http://10.0.2.2
 */
const LOCAL_HOST = '192.168.254.194';
const LOCAL_PATH = 'backend-api';
const PRODUCTION_URL = 'http://www.myhero.site/backend-api';

const isProduction = true;

// Android emulator: replace LOCAL_HOST with 10.0.2.2 in the line below.
export const API_BASE_URL = isProduction
  ? PRODUCTION_URL
  : `http://${LOCAL_HOST}/${LOCAL_PATH}`;

export const ENDPOINTS = {
  register: `${API_BASE_URL}/api/register.php`,
  login: `${API_BASE_URL}/api/login.php`,
  updateLocation: `${API_BASE_URL}/api/update_location.php`,
  getUsers: `${API_BASE_URL}/api/get_users.php`,
  sendMessage: `${API_BASE_URL}/api/send_message.php`,
  getMessages: `${API_BASE_URL}/api/get_messages.php`,
  getInbox: `${API_BASE_URL}/api/get_inbox.php`,
  getPublicMessages: `${API_BASE_URL}/api/get_public_messages.php`,
  sendPublicMessage: `${API_BASE_URL}/api/send_public_message.php`,
  editMessage: `${API_BASE_URL}/api/edit_message.php`,
  deleteMessage: `${API_BASE_URL}/api/delete_message.php`,
  uploadAvatar: `${API_BASE_URL}/api/upload_avatar.php`,
  changePin: `${API_BASE_URL}/api/change_pin.php`,
  setMeetup: `${API_BASE_URL}/api/set_meetup.php`,
};

export const POLL_INTERVAL_MS = 5000;

export const STORAGE_KEYS = {
  token: '@myhero/token',
  user: '@myhero/user',
  lastName: '@myhero/lastName',
};
