import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { noteSource } from './lib/cameFrom';
import { startCounting } from './lib/events';
import { notePartner } from './features/mayoreo/partner';
import { takeChatLink } from './features/mayoreo/chat/chatLink';
import './index.css';

/** 30 秒内最多刷新一次；断网时不刷新，否则页面会变成浏览器的报错页。 */
const reloadOnce = () => {
  const last = Number(sessionStorage.getItem('chunk_reload') || 0);
  if (navigator.onLine === false || Date.now() - last <= 30000) return;
  sessionStorage.setItem('chunk_reload', String(Date.now()));
  window.location.reload();
};

// 部署后 chunk 文件名变化导致 404，自动刷新一次获取新版本
window.addEventListener('error', (e) => {
  if (e.message?.includes('Failed to fetch dynamically imported module') ||
    e.message?.includes('Loading chunk') ||
    e.message?.includes('Loading CSS chunk')) {
    reloadOnce();
  }
}, true);

window.addEventListener('unhandledrejection', (e) => {
  // Supabase SDK 内部 AbortError（channel/auth cleanup），无害，静默处理
  if (e.reason?.name === 'AbortError' || e.reason?.message?.includes('aborted')) {
    e.preventDefault();
    return;
  }
  // 部署后 chunk 文件名变化导致动态导入失败，自动刷新
  if (e.reason?.message?.includes('Failed to fetch dynamically imported module')) {
    reloadOnce();
  }
});

noteSource();
notePartner();
takeChatLink();
if (!window.location.pathname.startsWith('/admin')) startCounting();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
