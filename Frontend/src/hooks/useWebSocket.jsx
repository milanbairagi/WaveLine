import { useState, useEffect, useRef, useCallback } from "react";

export const useWebSocket = (url) => {
  const [isConnected, setIsConnected] = useState(false);
  const [messages, setMessages] = useState([]);
  const [seenMessageIds, setSeenMessageIds] = useState([]);
  const [presence, setPresence] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const socketRef = useRef(null);

  const disconnect = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
      setIsConnected(false);
    }
    setTypingUsers([]);
  }, []);

  const connect = useCallback(
    (token) => {
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.close();
      }

      const ws = new WebSocket(url);
      socketRef.current = ws;

      ws.onopen = () => {
        // console.log("WebSocket connection established");
        setIsConnected(true);
        socketRef.current = ws;

        if (token) {
          ws.send(
            JSON.stringify({
              type: "auth",
              token: token,
            }),
          );
        }
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.type == "chat_message") {
          setMessages((prev) => [...prev, data.message]);
        } else if (data.type === "message_seen") {
          const { message_ids } = data;
          setSeenMessageIds((prev) => [...prev, ...message_ids]);
        } else if (data.type === "error") {
          disconnect();
        } else if (data.type === "authenticated") {
          setPresence(data.presence || []);
        } else if (data.type === "presence_update") {
          setPresence((prev) => [
            ...prev.filter((entry) => entry.user_id !== data.user_id),
            {
              user_id: data.user_id,
              is_online: data.is_online,
              last_seen: data.last_seen,
            },
          ]);
        } else if (data.type === "typing") {
          const chatId = Number(data.chat_id);

          setTypingUsers((prev) => {
            const withoutUser = prev.filter(
              (entry) =>
                entry.chat_id !== chatId || entry.user_id !== data.user_id,
            );
            return data.is_typing
              ? [...withoutUser, { chat_id: chatId, user_id: data.user_id }]
              : withoutUser;
          });
        }
      };

      ws.onclose = () => {
        // console.log("WebSocket connection closed");
        setIsConnected(false);
        socketRef.current = null;
      };

      ws.onerror = (error) => {
        console.error("WebSocket error:", error);
        setIsConnected(false);
        socketRef.current = null;
      };

      return ws;
    },
    [url, disconnect],
  );

  const sendMessage = useCallback((chatId, content) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          type: "chat_message",
          chat_id: chatId,
          content: content,
        }),
      );
    }
  }, []);

  const sendSeenMessageFlag = useCallback((chatId, messageIds) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          type: "messages_seen",
          chat_id: chatId,
          message_ids: messageIds,
        }),
      );
    }
  }, []);

  const sendTypingStatus = useCallback((chatId, isTyping) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          type: "typing",
          chat_id: chatId,
          is_typing: isTyping,
        }),
      );
    }
  }, []);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    connect,
    disconnect,
    sendMessage,
    isConnected,
    messages,
    setMessages,
    seenMessageIds,
    setSeenMessageIds,
    sendSeenMessageFlag,
    presence,
    typingUsers,
    sendTypingStatus,
    socketRef,
  };
};
