export type BrowserNotifPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getNotificationPermissionState(): BrowserNotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as BrowserNotifPermission;
}

export async function requestAndActivateNotifications(
  title: string,
  body: string
): Promise<{ granted: boolean; state: BrowserNotifPermission; inIframe: boolean }> {
  const inIframe = isRunningInIframe();
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { granted: false, state: 'unsupported', inIframe };
  }

  let perm: NotificationPermission = Notification.permission;
  if (perm !== 'granted') {
    try {
      perm = await new Promise<NotificationPermission>((resolve) => {
        const res = Notification.requestPermission((cbPerm) => resolve(cbPerm));
        if (res && typeof (res as Promise<NotificationPermission>).then === 'function') {
          (res as Promise<NotificationPermission>).then(resolve).catch(() => resolve(Notification.permission));
        }
      });
    } catch {
      perm = Notification.permission;
    }
  }

  if (perm === 'granted') {
    try {
      new Notification(title, {
        body,
        tag: 'freshstock-activation',
      });
    } catch {
      // Ignore if environment restricts constructor
    }
    return { granted: true, state: 'granted', inIframe };
  }

  return { granted: false, state: perm as BrowserNotifPermission, inIframe };
}

export function sendBrowserNotification(title: string, body: string, tag?: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, tag });
  } catch {
    // ignore
  }
}
