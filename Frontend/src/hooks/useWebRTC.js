import { useCallback, useEffect, useRef, useState } from "react";

const ICE_SERVERS = {
  iceServers: [
    {
      urls: ["stun:stun1.l.google.com:19302", "stun:stun2.l.google.com:19302"],
    },
  ],
};

const getMediaConstraints = (mediaType) => ({
  audio: true,
  video:
    mediaType === "video"
      ? { facingMode: "user", width: 640, height: 480, frameRate: 30 }
      : false,
});

const getErrorMessage = (error) =>
  error instanceof Error ? error.message : "Unable to start the call.";

export const useWebRTC = (socketRef, isConnected) => {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [incomingOffer, setIncomingOffer] = useState(null);
  const [activeChatId, setActiveChatId] = useState(null);
  const [callMediaType, setCallMediaType] = useState("video");
  const [callStatus, setCallStatus] = useState("connecting");
  const [callError, setCallError] = useState("");
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);

  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const activeChatIdRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const earlyCandidatesRef = useRef(new Map());

  const sendSignal = useCallback(
    (payload) => {
      const socket = socketRef.current;
      if (socket?.readyState !== WebSocket.OPEN) {
        return false;
      }

      socket.send(JSON.stringify({ type: "call", ...payload }));
      return true;
    },
    [socketRef],
  );

  const closePeerConnection = useCallback(() => {
    if (peerRef.current) {
      peerRef.current.ontrack = null;
      peerRef.current.onicecandidate = null;
      peerRef.current.onconnectionstatechange = null;
      peerRef.current.close();
      peerRef.current = null;
    }

    pendingCandidatesRef.current = [];
    earlyCandidatesRef.current.clear();
    remoteStreamRef.current = null;
    setRemoteStream(null);
  }, []);

  const stopLocalMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setIsMuted(false);
    setIsCameraEnabled(true);
  }, []);

  const clearCall = useCallback(() => {
    stopLocalMedia();
    closePeerConnection();
    activeChatIdRef.current = null;
    setActiveChatId(null);
    setIncomingOffer(null);
    setCallMediaType("video");
    setCallStatus("connecting");
    setCallError("");
  }, [closePeerConnection, stopLocalMedia]);

  const ensurePeerConnection = useCallback(() => {
    if (peerRef.current) {
      return peerRef.current;
    }

    const peer = new RTCPeerConnection(ICE_SERVERS);
    peer.ontrack = (event) => {
      const stream = remoteStreamRef.current ?? new MediaStream();
      if (!stream.getTracks().some((track) => track.id === event.track.id)) {
        stream.addTrack(event.track);
      }
      remoteStreamRef.current = stream;
      setRemoteStream(new MediaStream(stream.getTracks()));
    };
    peer.onicecandidate = (event) => {
      if (event.candidate && activeChatIdRef.current !== null) {
        sendSignal({
          chat_id: activeChatIdRef.current,
          payload_type: "candidate",
          candidate: event.candidate.toJSON(),
        });
      }
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") {
        setCallStatus("connected");
        setCallError("");
      } else if (peer.connectionState === "disconnected") {
        setCallStatus("reconnecting");
      } else if (peer.connectionState === "failed") {
        setCallError("The call connection failed. You can end the call and try again.");
      }
    };

    peerRef.current = peer;
    return peer;
  }, [sendSignal]);

  const addLocalMedia = useCallback(async (peer, mediaType) => {
    const stream = await navigator.mediaDevices.getUserMedia(
      getMediaConstraints(mediaType),
    );
    if (mediaType === "video" && stream.getVideoTracks().length === 0) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("The camera did not provide a video track.");
    }

    localStreamRef.current = stream;
    setLocalStream(stream);
    setIsMuted(false);
    setIsCameraEnabled(mediaType === "video");
    stream.getTracks().forEach((track) => {
      peer.addTrack(track, stream);
      const transceiver = peer
        .getTransceivers()
        .find((item) => item.sender.track?.id === track.id);

      if (!transceiver) {
        throw new Error(`Failed to negotiate the local ${track.kind} track.`);
      }
      if (
        transceiver.direction === "recvonly" ||
        transceiver.direction === "inactive"
      ) {
        transceiver.direction = "sendrecv";
      }
    });
    return stream;
  }, []);

  const flushPendingCandidates = useCallback(async (peer) => {
    const pending = pendingCandidatesRef.current;
    pendingCandidatesRef.current = [];
    for (const candidate of pending) {
      await peer.addIceCandidate(candidate);
    }
  }, []);

  const receiveSignal = useCallback(
    async (message) => {
      if (message.type !== "call") {
        return;
      }

      const chatId = Number(message.chat_id);
      if (!Number.isFinite(chatId)) {
        return;
      }

      if (message.payload_type === "offer") {
        if (activeChatIdRef.current !== null) {
          return;
        }

        const mediaType = message.media_type === "audio" ? "audio" : "video";
        activeChatIdRef.current = chatId;
        setCallMediaType(mediaType);
        setActiveChatId(chatId);
        setCallStatus("incoming");
        setCallError("");
        pendingCandidatesRef.current =
          earlyCandidatesRef.current.get(chatId) ?? [];
        earlyCandidatesRef.current.delete(chatId);
        setIncomingOffer({ chatId, sdp: message.sdp, mediaType });
        ensurePeerConnection();
        return;
      }

      if (
        message.payload_type === "candidate" &&
        chatId !== activeChatIdRef.current
      ) {
        if (activeChatIdRef.current === null && message.candidate) {
          const candidates = earlyCandidatesRef.current.get(chatId) ?? [];
          candidates.push(message.candidate);
          earlyCandidatesRef.current.set(chatId, candidates);
        }
        return;
      }
      if (chatId !== activeChatIdRef.current) {
        return;
      }

      const peer = ensurePeerConnection();
      if (message.payload_type === "answer") {
        await peer.setRemoteDescription(message.sdp);
        await flushPendingCandidates(peer);
      } else if (message.payload_type === "candidate" && message.candidate) {
        if (peer.remoteDescription) {
          await peer.addIceCandidate(message.candidate);
        } else {
          pendingCandidatesRef.current.push(message.candidate);
        }
      } else if (message.payload_type === "hangup") {
        clearCall();
      }
    },
    [clearCall, ensurePeerConnection, flushPendingCandidates],
  );

  useEffect(() => {
    const socket = socketRef.current;
    if (!isConnected || !socket) {
      return undefined;
    }

    const handleMessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        console.error("Could not parse WebSocket call signal:", error);
        return;
      }

      receiveSignal(message).catch((error) => {
        console.error("Failed to process WebRTC call signal:", error);
        setCallError(getErrorMessage(error));
      });
    };

    socket.addEventListener("message", handleMessage);
    return () => socket.removeEventListener("message", handleMessage);
  }, [isConnected, receiveSignal, socketRef]);

  const startCall = useCallback(
    async (chatId, mediaType = "video") => {
      if (!isConnected || socketRef.current?.readyState !== WebSocket.OPEN) {
        const error = new Error(
          "The chat connection is unavailable. Try again shortly.",
        );
        setCallError(error.message);
        throw error;
      }
      if (activeChatIdRef.current !== null) {
        const error = new Error("Finish the current call before starting another.");
        setCallError(error.message);
        throw error;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        const error = new Error(
          "This browser does not support camera and microphone access.",
        );
        setCallError(error.message);
        throw error;
      }

      const normalizedChatId = Number(chatId);
      if (!Number.isFinite(normalizedChatId)) {
        const error = new Error("This chat is not available for calling.");
        setCallError(error.message);
        throw error;
      }

      activeChatIdRef.current = normalizedChatId;
      setActiveChatId(normalizedChatId);
      setCallMediaType(mediaType);
      setCallStatus("connecting");
      setCallError("");

      try {
        const peer = ensurePeerConnection();
        await addLocalMedia(peer, mediaType);
        const offer = await peer.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: mediaType === "video",
        });
        await peer.setLocalDescription(offer);
        if (
          !sendSignal({
            chat_id: normalizedChatId,
            media_type: mediaType,
            payload_type: "offer",
            sdp: offer,
          })
        ) {
          throw new Error("The chat connection closed before the call could start.");
        }
      } catch (error) {
        clearCall();
        setCallError(getErrorMessage(error));
        throw error;
      }
    },
    [
      addLocalMedia,
      clearCall,
      ensurePeerConnection,
      isConnected,
      sendSignal,
      socketRef,
    ],
  );

  const answerCall = useCallback(async () => {
    const offer = incomingOffer;
    if (!offer) {
      const error = new Error("There is no incoming call to answer.");
      setCallError(error.message);
      throw error;
    }
    if (!isConnected || socketRef.current?.readyState !== WebSocket.OPEN) {
      const error = new Error(
        "The chat connection is unavailable. Try again shortly.",
      );
      setCallError(error.message);
      throw error;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      const error = new Error(
        "This browser does not support camera and microphone access.",
      );
      setCallError(error.message);
      throw error;
    }

    try {
      const peer = ensurePeerConnection();
      await peer.setRemoteDescription(offer.sdp);
      await addLocalMedia(peer, offer.mediaType);
      await flushPendingCandidates(peer);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      if (
        !sendSignal({
          chat_id: offer.chatId,
          payload_type: "answer",
          sdp: answer,
        })
      ) {
        throw new Error("The chat connection closed before you could answer.");
      }
      setIncomingOffer(null);
      setCallStatus("connecting");
      setCallError("");
    } catch (error) {
      stopLocalMedia();
      closePeerConnection();
      activeChatIdRef.current = offer.chatId;
      setActiveChatId(offer.chatId);
      setIncomingOffer(offer);
      setCallStatus("incoming");
      setCallError(getErrorMessage(error));
      throw error;
    }
  }, [
    addLocalMedia,
    closePeerConnection,
    ensurePeerConnection,
    flushPendingCandidates,
    incomingOffer,
    isConnected,
    sendSignal,
    socketRef,
    stopLocalMedia,
  ]);

  const endCall = useCallback(() => {
    const chatId = activeChatIdRef.current;
    if (chatId !== null) {
      sendSignal({ chat_id: chatId, payload_type: "hangup" });
    }
    clearCall();
  }, [clearCall, sendSignal]);

  const rejectCall = useCallback(() => {
    endCall();
  }, [endCall]);

  const toggleMute = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    const nextMuted = !isMuted;
    tracks.forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    if (callMediaType !== "video") {
      return;
    }
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    const nextEnabled = !isCameraEnabled;
    tracks.forEach((track) => {
      track.enabled = nextEnabled;
    });
    setIsCameraEnabled(nextEnabled);
  }, [callMediaType, isCameraEnabled]);

  useEffect(() => {
    if (!isConnected && activeChatIdRef.current !== null) {
      clearCall();
      setCallError("The chat connection was lost. The call has ended.");
    }
  }, [clearCall, isConnected]);

  useEffect(
    () => () => {
      stopLocalMedia();
      closePeerConnection();
    },
    [closePeerConnection, stopLocalMedia],
  );

  return {
    localStream,
    remoteStream,
    incomingOffer,
    activeChatId,
    callMediaType,
    callStatus,
    callError,
    setCallError,
    isMuted,
    isCameraEnabled,
    startCall,
    answerCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleCamera,
  };
};
