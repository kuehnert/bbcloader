import axios from 'axios';

// Frontend and backend are served from the same origin (one Docker container),
// so the API lives under the relative path /api.
const bbcApi = axios.create({
  baseURL: import.meta.env.VITE_API_ENDPOINT || '/api',
});

export default bbcApi;
