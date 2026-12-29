import { createSignal } from "solid-js";

export type Notification = { message: string; type?: "info" | "success" | "error" };

const SHOWN_FOR = 3000;

const [notifications, setNotifications] = createSignal<Notification[]>([]);

export { notifications };

export const dismiss = (notification: Notification) =>
    setNotifications((all) => all.filter((other) => other !== notification));

export const notify = (notification: Notification) => {
    setNotifications((all) => [...all, notification]);
    setTimeout(() => dismiss(notification), SHOWN_FOR);
};
