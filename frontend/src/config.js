export const API_CONFIG = {
  baseUrl: import.meta.env.VITE_API_BASE_URL || "http://localhost:8000",
  wsUrl: import.meta.env.VITE_WS_URL || "ws://localhost:8000/ws",
  endpoints: {
    status: "/status",
    blockIp: (ip) => `/block/${encodeURIComponent(ip)}`,
    unblockIp: (ip) => `/unblock/${encodeURIComponent(ip)}`,
    resetDemo: "/reset",
  },
};
