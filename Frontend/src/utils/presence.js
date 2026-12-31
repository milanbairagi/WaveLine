export const getPresenceLabel = (presence) => {
  if (presence?.is_online) {
    return "Online";
  }
  if (!presence?.last_seen) {
    return "Offline";
  }

  const lastSeen = new Date(presence.last_seen);
  if (Number.isNaN(lastSeen.getTime())) {
    return "Offline";
  }

  return `Last seen ${new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(lastSeen)}`;
};
