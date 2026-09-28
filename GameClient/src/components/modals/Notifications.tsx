import { useNotification } from "../../utils/NotificationContext";

export default function Notifications() {
  const { notifications } = useNotification();

  return (
    <div className="fixed top-4 right-4 z-[1000] flex flex-col gap-2 max-w-sm pointer-events-none">
      {notifications.map((n, i) => (
        <div
          key={i}
          role="status"
          className={`panel animate-fade-in px-4 py-2.5 text-sm border-l-4 ${n.type === "error"
            ? "border-l-wine"
            : n.type === "success"
              ? "border-l-felt-500"
              : "border-l-navy"
            }`}
        >
          {n.message}
        </div>
      ))}
    </div>
  );
}
