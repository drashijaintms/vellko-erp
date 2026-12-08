import { useState, useEffect } from 'react';

let cachedClientIp = '';
let pendingIpPromise = null;

async function fetchJsonWithTimeout(url, timeoutMs = 1500) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : {});
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) return '';
    const data = await res.json();
    return typeof data?.ip === 'string' ? data.ip.trim() : '';
  } catch {
    return '';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Resolves the visitor's public IP address via same-origin `/api/ip`,
 * falling back to `api.ipify.org` when running without the PHP/Node backend.
 */
export async function getClientIp() {
  if (typeof window === 'undefined') return '';
  if (cachedClientIp) return cachedClientIp;
  if (pendingIpPromise) return pendingIpPromise;

  pendingIpPromise = (async () => {
    const localIp = await fetchJsonWithTimeout('/api/ip');
    if (localIp) {
      cachedClientIp = localIp;
      return localIp;
    }
    const fallbackIp = await fetchJsonWithTimeout('https://api.ipify.org?format=json');
    if (fallbackIp) {
      cachedClientIp = fallbackIp;
    }
    return cachedClientIp;
  })().finally(() => {
    pendingIpPromise = null;
  });

  return pendingIpPromise;
}

/**
 * SSR-safe hook returning the visitor's IP address once resolved on mount.
 */
export function useClientIp() {
  const [ipAddress, setIpAddress] = useState(cachedClientIp);

  useEffect(() => {
    let active = true;
    if (!cachedClientIp) {
      getClientIp().then((ip) => {
        if (active && ip) setIpAddress(ip);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  return ipAddress;
}

/**
 * Strips non-digit characters and caps phone input to 10 digits.
 */
export function sanitizePhoneNumber(value = '') {
  return String(value).replace(/\D/g, '').slice(0, 10);
}
