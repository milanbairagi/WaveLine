import { useNavigate } from "react-router-dom";
import {
  useEffect,
  useState,
  useRef,
  useLayoutEffect,
  useCallback,
} from "react";
import api from "../api";
import { useUser } from "../context/userContext";
import { ACCESS_TOKEN } from "../constants";
import ChatMessage from "./ChatMessage";
import Avatar from "./Avatar";
import { getPresenceLabel } from "../utils/presence";
import {
  IoSendOutline,
  IoChatbubbleEllipsesOutline,
  IoArrowBack,
  IoCloseOutline,
  IoCallOutline,
  IoVideocamOutline,
} from "react-icons/io5";

const ChatMessages = ({
  chatId,
  sendMessage,
  isConnected,
  wsMessages,
  clearWsMessage,
  seenMessageIds,
  setSeenMessageIds,
  sendSeenMessageFlag,
  presence = [],
  typingUsers = [],
  sendTypingStatus,
  startCall,
  callDisabled,
}) => {
  const [chatMessages, setChatMessages] = useState([]); // All chat messages
  const [message, setMessage] = useState(""); // New message input
  const [loading, setLoading] = useState(true);
  const [chatInfo, setChatInfo] = useState(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false); // For pagination loading state
  const [shouldScrollToBottom, setShouldScrollToBottom] = useState(true); // To track if we should auto-scroll to bottom

  const messagesStartRef = useRef(null);
  const messagesEndRef = useRef(null);
  const nextPageURL = useRef(null); // Pagination states
  const messagesContainerRef = useRef(null);
  const scrollAdjustmentRef = useRef({
    previousScrollTop: 0,
    previousScrollHeight: 0,
  }); // To store previous scroll value {previousPosition, previousHeight}

  const { user } = useUser();
  const navigate = useNavigate();

  const fetchMessages = useCallback(async () => {
    try {
      const response = await api.get(`/chats/${chatId}/messages`);
      const results = await response.data.results;
      setChatMessages(results);
      nextPageURL.current = response.data.next;
    } catch (error) {
      console.error("Error fetching messages:", error);
      if (error.response?.status === 400) {
        navigate("/");
      }
    } finally {
      setLoading(false);
    }
  }, [chatId, navigate]);

  const fetchChatInfo = useCallback(async () => {
    try {
      const response = await api.get(`/chats/${chatId}/`);
      setChatInfo(response.data);
    } catch (error) {
      // TODO: Show error message to user
      if (
        error.response?.status === 400 ||
        error.response?.status === 403 ||
        error.response?.status === 404
      ) {
        navigate("/");
      }
    }
  }, [chatId, navigate]);

  // Load more messages for pagination
  const loadMoreMessages = useCallback(async () => {
    if (!nextPageURL.current || isLoadingMore) return;

    const container = messagesContainerRef.current;
    const previousScrollHeight = container.scrollHeight; // Old height
    const previousScrollTop = container.scrollTop; // Old scroll position

    try {
      setIsLoadingMore(true);
      setShouldScrollToBottom(false); // Prevent scrolling to bottom
      const response = await api.get(nextPageURL.current);
      const results = await response.data.results;

      // Store scroll adjustment data
      scrollAdjustmentRef.current = { previousScrollTop, previousScrollHeight };

      setChatMessages((prev) => [...results, ...prev]);
      nextPageURL.current = response.data.next;
    } catch (error) {
      console.error("Error loading more messages:", error);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore]);

  // Process incoming WebSocket messages
  useEffect(() => {
    if (wsMessages.length > 0) {
      setChatMessages((prev) => [...prev, ...wsMessages]);
      clearWsMessage(); // Clear messages after processing
    }
  }, [wsMessages, clearWsMessage]);

  // Handle sending new message
  const handleSendMessage = (event) => {
    event.preventDefault();
    if (message.trim() && isConnected) {
      sendMessage(chatId, message.trim());
      sendTypingStatus(chatId, false);
      setMessage("");
    }
  };

  // Update messages status to "seen" when other participant views them
  useEffect(() => {
    if (seenMessageIds.length > 0) {
      setChatMessages((prevMessages) =>
        prevMessages.map((msg) =>
          seenMessageIds.includes(msg.id) ? { ...msg, status: "seen" } : msg,
        ),
      );
      setSeenMessageIds([]); // Clear after processing
    }
  }, [seenMessageIds, setSeenMessageIds]);

  // Mark messages as seen when they come into view
  useEffect(() => {
    if (chatMessages.length > 0 && user) {
      const unseenMessageIds = chatMessages
        .filter((msg) => msg.sender !== user.id && msg.status !== "seen")
        .map((msg) => msg.id);
      if (unseenMessageIds.length > 0) {
        sendSeenMessageFlag(chatId, unseenMessageIds);
      }
    }
  }, [chatMessages, user, chatId, sendSeenMessageFlag]);

  useEffect(() => {
    fetchChatInfo();
    fetchMessages();
  }, [fetchChatInfo, fetchMessages]);

  useEffect(() => {
    if (!isProfileOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsProfileOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isProfileOpen]);

  useEffect(() => {
    return () => sendTypingStatus(chatId, false);
  }, [chatId, sendTypingStatus]);

  // Infinite scroll using IntersectionObserver
  useEffect(() => {
    if (loading) return; // Don't set up observer while loading

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isLoadingMore) {
          loadMoreMessages();
        }
      },
      { threshold: 1.0 },
    );

    if (messagesStartRef.current) {
      observer.observe(messagesStartRef.current);
    }

    return () => {
      observer.disconnect();
    };
  }, [loading, isLoadingMore, loadMoreMessages]);

  const scrollToPreviousPosition = useCallback(() => {
    if (
      scrollAdjustmentRef.current &&
      messagesContainerRef.current &&
      !shouldScrollToBottom
    ) {
      const { previousScrollTop, previousScrollHeight } =
        scrollAdjustmentRef.current;
      const container = messagesContainerRef.current;
      const newScrollHeight = container.scrollHeight;
      const heightDiff = newScrollHeight - previousScrollHeight;
      container.scrollTop = previousScrollTop + heightDiff;
      scrollAdjustmentRef.current = null; // Reset after adjustment

      setShouldScrollToBottom(true); // Reset for next time
    }
  }, [scrollAdjustmentRef, shouldScrollToBottom]);

  // Only scroll to bottom if not loading more messages (i.e., on initial load or new message)
  // shouldScrollToBottom is set to false when loading more messages
  useLayoutEffect(() => {
    if (shouldScrollToBottom && !isLoadingMore) {
      scrollToBottom();
    }
  }, [chatMessages, isLoadingMore, shouldScrollToBottom]);

  // Handle scroll adjustment after DOM updates
  useLayoutEffect(() => {
    scrollToPreviousPosition();
  }, [scrollToPreviousPosition, chatMessages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  if (!user) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <p className="text-lg text-text-secondary dark:text-dark-text-secondary">
            Please log in to view chat messages.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-text-secondary dark:text-dark-text-secondary">
            Loading messages...
          </p>
        </div>
      </div>
    );
  }

  const otherParticipant = chatInfo?.participants_detail?.find(
    (p) => p.id !== user.id,
  );
  const otherPresence =
    presence.find((entry) => entry.user_id === otherParticipant?.id) ||
    otherParticipant;
  const isOtherParticipantTyping = typingUsers.some(
    (entry) =>
      Number(entry.chat_id) === Number(chatId) &&
      entry.user_id === otherParticipant?.id,
  );

  const handleMessageChange = (event) => {
    const nextMessage = event.target.value;
    setMessage(nextMessage);
    sendTypingStatus(chatId, Boolean(nextMessage.trim()));
  };

  const handleMessageFocus = () => {
    if (message.trim()) {
      sendTypingStatus(chatId, true);
    }
  };

  const handleMessageBlur = () => {
    sendTypingStatus(chatId, false);
  };

  const handleStartCall = async (mediaType) => {
    try {
      await startCall(chatId, mediaType);
    } catch (error) {
      console.error("Unable to start call:", error);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full">
      {/* Chat Header */}
      <div className="bg-neutral-bg-50 dark:bg-dark-bg-100 border-b border-neutral-bg-300 dark:border-dark-bg-300 px-4 py-4">
        <div className="flex items-center space-x-3">
          <button
            onClick={() => navigate(-1)}
            className="sm:hidden p-2 rounded-full hover:bg-neutral-bg-200 dark:hover:bg-dark-bg-200 transition-all duration-200"
          >
            <IoArrowBack className="w-5 h-5 text-text-primary dark:text-dark-text-primary" />
          </button>
          {/* Avatar */}
          <Avatar name={otherParticipant?.username} />

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold text-text-primary dark:text-dark-text-primary">
              {otherParticipant ? (
                <button
                  type="button"
                  onClick={() => setIsProfileOpen(true)}
                  aria-haspopup="dialog"
                  aria-label={`View ${otherParticipant.username}'s profile`}
                  className="max-w-full truncate text-left hover:text-primary-600 focus-visible:underline dark:hover:text-primary-400"
                >
                  {otherParticipant.username}
                </button>
              ) : (
                `Chat ${chatId}`
              )}
            </h1>
            <div className="flex items-center space-x-2">
              <div
                className={`w-2 h-2 rounded-full ${otherPresence?.is_online ? "bg-secondary-500" : "bg-text-tertiary dark:bg-dark-text-tertiary"}`}
              ></div>
              <span className="text-sm text-text-secondary dark:text-dark-text-secondary">
                {isOtherParticipantTyping
                  ? "Typing..."
                  : getPresenceLabel(otherPresence)}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void handleStartCall("audio")}
              disabled={callDisabled}
              aria-label="Start audio call"
              title="Audio call"
              className="rounded-full p-2 text-primary-600 transition hover:bg-neutral-bg-200 disabled:cursor-not-allowed disabled:opacity-40 dark:text-primary-300 dark:hover:bg-dark-bg-200"
            >
              <IoCallOutline className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => void handleStartCall("video")}
              disabled={callDisabled}
              aria-label="Start video call"
              title="Video call"
              className="rounded-full p-2 text-primary-600 transition hover:bg-neutral-bg-200 disabled:cursor-not-allowed disabled:opacity-40 dark:text-primary-300 dark:hover:bg-dark-bg-200"
            >
              <IoVideocamOutline className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {isProfileOpen && otherParticipant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close profile"
            onClick={() => setIsProfileOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-profile-name"
            className="relative w-full max-w-sm rounded-2xl border border-neutral-bg-300 bg-neutral-bg-50 p-6 shadow-2xl dark:border-dark-bg-300 dark:bg-dark-bg-100"
          >
            <button
              type="button"
              onClick={() => setIsProfileOpen(false)}
              aria-label="Close profile"
              className="absolute right-3 top-3 rounded-full p-2 text-text-secondary hover:bg-neutral-bg-200 dark:text-dark-text-secondary dark:hover:bg-dark-bg-200"
            >
              <IoCloseOutline className="h-5 w-5" />
            </button>
            <div className="flex flex-col items-center pt-3 text-center">
              <Avatar
                name={otherParticipant.username}
                style="h-20 w-20 text-3xl"
              />
              <h2
                id="chat-profile-name"
                className="mt-4 break-all text-xl font-semibold text-text-primary dark:text-dark-text-primary"
              >
                {otherParticipant.username}
              </h2>
            </div>
            <div className="mt-6 border-t border-neutral-bg-300 pt-4 dark:border-dark-bg-300">
              <p className="text-xs font-medium uppercase tracking-wide text-text-tertiary dark:text-dark-text-tertiary">
                Status
              </p>
              <p className="mt-1 text-sm text-text-primary dark:text-dark-text-primary">
                {getPresenceLabel(otherPresence)}
              </p>
            </div>
          </section>
        </div>
      )}

      {/* Pagination Area */}
      {/* <button className="bg-primary-500 text-white px-4 py-2 rounded w-fit mx-auto" onClick={loadMoreMessages}>Load More</button> */}

      {/* Messages Area */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-scroll p-4 space-y-4 bg-linear-to-br from-neutral-bg-200 to-neutral-bg-300 dark:from-dark-bg-200 dark:to-dark-bg-300"
      >
        <div ref={messagesStartRef} className="w-full h-10"></div>
        {isLoadingMore && (
          <div className="text-center mb-2">
            <div className="w-6 h-6 border-4 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
          </div>
        )}
        {chatMessages.length === 0 ? (
          <div className="text-center py-12">
            <div className="w-16 h-16 bg-linear-to-br from-primary-100 to-primary-200 dark:from-dark-bg-100 dark:to-dark-bg-200 rounded-full flex items-center justify-center mx-auto mb-4">
              <IoChatbubbleEllipsesOutline className="w-8 h-8 text-primary-500" />
            </div>
            <p className="text-text-secondary dark:text-dark-text-secondary">
              No messages yet. Start the conversation!
            </p>
          </div>
        ) : (
          chatMessages.map((msg) => {
            const isOwn = msg.sender === user.id;

            return (
              <ChatMessage
                key={msg.id}
                message={msg}
                isOwn={isOwn}
                user={user}
              />
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Message Input */}
      <div className="bg-neutral-bg-50 dark:bg-dark-bg-100 border-t border-neutral-bg-300 dark:border-dark-bg-300 p-4">
        <form
          onSubmit={handleSendMessage}
          className="flex items-center space-x-3"
        >
          <div className="flex-1 relative">
            <input
              type="text"
              placeholder="Type your message..."
              value={message}
              onChange={handleMessageChange}
              onFocus={handleMessageFocus}
              onBlur={handleMessageBlur}
              className="w-full px-4 py-3 pr-12 border border-neutral-bg-300 dark:border-dark-bg-300 rounded-2xl bg-neutral-bg-100 dark:bg-dark-bg-200 text-text-primary dark:text-dark-text-primary placeholder-text-tertiary dark:placeholder-dark-text-tertiary focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all duration-200 resize-none"
              disabled={!isConnected}
            />
          </div>
          <button
            type="submit"
            disabled={!message.trim() || !isConnected}
            className={`p-3 rounded-2xl transition-all duration-200 ${
              message.trim() && isConnected
                ? "bg-linear-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white shadow-lg hover:shadow-xl transform hover:scale-[1.02]"
                : "bg-neutral-bg-300 dark:bg-dark-bg-300 text-text-tertiary dark:text-dark-text-tertiary cursor-not-allowed"
            }`}
          >
            <IoSendOutline className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};

export default ChatMessages;
