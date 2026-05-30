import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { motion } from 'motion/react';
import { 
  MessageSquare, Send, Shield, User, RefreshCw, AlertCircle, 
  CheckCircle, Smartphone, Mail, Clock, HelpCircle, Reply, CornerDownRight, X,
  Check, CheckCheck
} from 'lucide-react';
import { format } from 'date-fns';

export default function Forum() {
  const { user } = useAuth();
  const [messages, setMessages] = React.useState([]);
  const [activeUserIds, setActiveUserIds] = React.useState([]);
  const [inputMsg, setInputMsg] = React.useState('');
  const [wsStatus, setWsStatus] = React.useState('connecting'); // 'connected', 'disconnected', 'connecting'
  const [isLoadingHistory, setIsLoadingHistory] = React.useState(true);
  const [isSending, setIsSending] = React.useState(false);
  const [errorText, setErrorText] = React.useState('');
  const [replyToMessage, setReplyToMessage] = React.useState(null); // { id, user_name, message }
  const [typingUsers, setTypingUsers] = React.useState({}); // { [userId]: { user_name, user_role, lastActiveTime } }
  
  // Ref for auto-scrolling to the latest message
  const chatBottomRef = React.useRef(null);
  const wsRef = React.useRef(null);
  const reconnectTimeoutRef = React.useRef(null);
  const pingIntervalRef = React.useRef(null);
  const localTypingTimeoutRef = React.useRef(null);
  const lastSentTypingRef = React.useRef(false);

  // Quick report templates for easy click-to-dispatch reporting
  const quickReports = [
    { text: "All inventory counts verified OK.", label: "Count OK" },
    { text: "Low stock levels detected. Action required.", label: "Need Stock" },
    { text: "Checked warehouse safety ranges.", label: "Safety Pass" },
    { text: "Urgent: Batch expiry reported.", label: "Expiry Alert" },
    { text: "Daily storage report updated.", label: "Report Sent" }
  ];

  // Post read action to the server
  const markMessagesAsRead = React.useCallback(async (messageIds) => {
    if (!messageIds || messageIds.length === 0 || !user) return;
    try {
      await apiFetch('/api/forum/read', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message_ids: messageIds })
      });
    } catch (err) {
      console.error('Failed to mark messages as read:', err);
    }
  }, [user]);

  // Load chat history from SQLite / MySQL database
  const loadChatHistory = async () => {
    try {
      setIsLoadingHistory(true);
      const res = await apiFetch('/api/forum/messages');
      if (res.ok) {
        const data = await res.json();
        const chatMessages = data.messages || [];
        const activeIds = data.activeUserIds || [];
        setMessages(chatMessages);
        setActiveUserIds(activeIds);

        // Auto-mark any historical messages as read if unread by user and you are logged in
        if (user) {
          const unreadIds = chatMessages
            .filter(m => !m.read_by?.includes(user.id))
            .map(m => m.id);
          if (unreadIds.length > 0) {
            markMessagesAsRead(unreadIds);
          }
        }
      } else {
        setErrorText('Failed to load discussion logs.');
      }
    } catch (err) {
      console.error('History fetch failure:', err);
      setErrorText('Discussion server unavailable right now.');
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Setup WebSocket connection with automatic reconnect
  const connectWebSocket = React.useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch (e) {}
    }

    setWsStatus('connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    console.log('[CLIENT WEBSOCKET] Establishing stream to:', wsUrl);
    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    socket.onopen = () => {
      console.log('[CLIENT WEBSOCKET] Connection established successfully.');
      setWsStatus('connected');
      loadChatHistory();

      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
      }
      // Keep-alive heartbeat every 15 seconds
      pingIntervalRef.current = setInterval(() => {
        if (socket.readyState === 1) { // OPEN
          socket.send(JSON.stringify({ type: 'ping' }));
        }
      }, 15000);
    };

    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'forum:message') {
          const freshMessage = payload.data;
          
          // IDEMPOTENCE GUARD: Check if message with this ID already exists
          setMessages((prev) => {
            const exists = prev.some(m => m.id === freshMessage.id);
            if (exists) return prev; // Avoid duplicate appends
            return [...prev, freshMessage];
          });

          // If we receive a message sent by someone else, auto-read it!
          if (user && String(freshMessage.user_id) !== String(user.id)) {
            markMessagesAsRead([freshMessage.id]);
          }
        } else if (payload.type === 'forum:read_receipt') {
          const { user_id, message_ids } = payload.data;
          setMessages((prev) => 
            prev.map(m => {
              if (message_ids.includes(m.id)) {
                const readByArray = m.read_by || [];
                const nextReadBy = readByArray.includes(user_id) ? readByArray : [...readByArray, user_id];
                // Recalculate read_by_all
                const read_by_all = activeUserIds.length > 0 && activeUserIds.every(uid => nextReadBy.includes(uid));
                return {
                  ...m,
                  read_by: nextReadBy,
                  read_by_all
                };
              }
              return m;
            })
          );
        } else if (payload.type === 'forum:typing') {
          const { user_id, user_name, user_role, is_typing } = payload.data;
          if (user_id && String(user_id) !== String(user?.id)) {
            setTypingUsers((prev) => {
              const copy = { ...prev };
              if (is_typing) {
                copy[user_id] = { user_name, user_role, lastActiveTime: Date.now() };
              } else {
                delete copy[user_id];
              }
              return copy;
            });
          }
        }
      } catch (err) {
        console.error('Error handling websocket message payload:', err);
      }
    };

    socket.onclose = () => {
      console.log('[CLIENT WEBSOCKET] Connection drops. Retrying backing off...');
      setWsStatus('disconnected');
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
      
      reconnectTimeoutRef.current = setTimeout(() => {
        connectWebSocket();
      }, 4000);
    };

    socket.onerror = (err) => {
      console.error('[CLIENT WEBSOCKET ERROR]', err);
      setWsStatus('disconnected');
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
    };
  }, []);

  // Initialize and load
  React.useEffect(() => {
    connectWebSocket();
    
    return () => {
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      }
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (localTypingTimeoutRef.current) {
        clearTimeout(localTypingTimeoutRef.current);
      }
    };
  }, [connectWebSocket]);

  // Clean offline/silent typing users periodically
  React.useEffect(() => {
    const timer = setInterval(() => {
      setTypingUsers((prev) => {
        let changed = false;
        const now = Date.now();
        const copy = { ...prev };
        Object.keys(copy).forEach((id) => {
          if (now - copy[id].lastActiveTime > 4000) {
            delete copy[id];
            changed = true;
          }
        });
        return changed ? copy : prev;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Auto scroll to newest messages
  React.useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, typingUsers]);

  // Sends active typing state to other users
  const notifyTypingStatus = React.useCallback((isTyping) => {
    if (wsRef.current && wsRef.current.readyState === 1 && user) {
      if (lastSentTypingRef.current !== isTyping) {
        try {
          wsRef.current.send(JSON.stringify({
            type: 'typing',
            user_id: user.id,
            user_name: user.name,
            user_role: user.role,
            is_typing: isTyping
          }));
          lastSentTypingRef.current = isTyping;
        } catch (e) {
          console.error('[TYPING EMIT ERROR]', e);
        }
      }
    }
  }, [user]);

  // Group messages
  const displayRoots = React.useMemo(() => {
    return messages.filter(m => {
      if (!m.parent_id) return true;
      // If parent_id exists, check if parent exists in our loaded set
      const parentExists = messages.some(p => p.id === m.parent_id);
      return !parentExists; // If parent is missing, treat as root!
    });
  }, [messages]);

  const repliesByParentId = React.useMemo(() => {
    const map = {};
    messages.forEach(m => {
      if (m.parent_id) {
        const parentExists = messages.some(p => p.id === m.parent_id);
        if (parentExists) {
          if (!map[m.parent_id]) {
            map[m.parent_id] = [];
          }
          map[m.parent_id].push(m);
        }
      }
    });
    return map;
  }, [messages]);

  // Handle message sending (REST based to assure authentication and broadcast fallback)
  const handleSend = async (messageText) => {
    const text = messageText || inputMsg;
    if (!text || text.trim() === '') return;

    setIsSending(true);

    // Stop local typing detection immediately when message is sent
    if (localTypingTimeoutRef.current) {
      clearTimeout(localTypingTimeoutRef.current);
    }
    notifyTypingStatus(false);

    try {
      const payload = { message: text.trim() };
      if (replyToMessage) {
        payload.parent_id = replyToMessage.id;
      }

      const response = await apiFetch('/api/forum/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        if (!messageText) {
          setInputMsg('');
        }
        setReplyToMessage(null); // Clear reply mode on success
      } else {
        const errData = await response.json();
        alert(errData.error || 'Failed to dispatch message.');
      }
    } catch (err) {
      console.error('Message post error:', err);
      alert('Unable to publish. Verify connection.');
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Visual Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600 border border-indigo-100">
              <MessageSquare size={20} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Staff-Admin Discussion Forum</h2>
              <p className="text-xs text-slate-500 font-medium">Interactive secure chatroom & fast nested threads</p>
            </div>
          </div>
        </div>

        {/* Real-time Status and Actions */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200">
            <span className={`w-2 h-2 rounded-full ${
              wsStatus === 'connected' ? 'bg-emerald-500 animate-pulse' :
              wsStatus === 'connecting' ? 'bg-amber-500 animate-spin' :
              'bg-red-500'
            }`} />
            <span className="text-[11px] font-bold text-slate-600 capitalize">
              {wsStatus === 'connected' ? 'Live Stream Active' :
               wsStatus === 'connecting' ? 'Establishing stream...' :
               'Offline (Auto-Reconnecting)'}
            </span>
          </div>
          <button
            onClick={loadChatHistory}
            className="p-2 bg-slate-50 border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-100 transition-all text-xs flex items-center gap-1.5"
            title="Reload Message History"
          >
            <RefreshCw size={14} className={isLoadingHistory ? 'animate-spin' : ''} />
            <span className="font-bold">Sync History</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-stretch">
        
        {/* Sidebar: User Details & Instants */}
        <div className="lg:col-span-1 space-y-4 flex flex-col justify-between">
          
          {/* Active User Card & Instructions */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4 flex-1">
            <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider text-slate-400">Your Identity</h3>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-sm font-bold shadow-sm">
                {user?.name ? user.name.charAt(0) : 'U'}
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{user?.name}</h4>
                <div className="flex items-center gap-1 mt-0.5">
                  {user?.role === 'admin' ? (
                    <span className="text-[9px] bg-amber-50 text-amber-700 font-bold px-1.5 py-0.5 rounded border border-amber-100 flex items-center gap-0.5">
                      <Shield size={10} />
                      Administrator
                    </span>
                  ) : (
                    <span className="text-[9px] bg-emerald-50 text-emerald-700 font-bold px-1.5 py-0.5 rounded border border-emerald-100 flex items-center gap-0.5">
                      <User size={10} />
                      Staff
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider text-slate-400">Threads Guide</h3>
              <p className="text-xs text-slate-500 leading-relaxed font-semibold">
                Click the <span className="inline-flex items-center font-bold text-indigo-600"><Reply size={11} className="mr-0.5" /> reply</span> icon on any message to nest your response and keep the discussions organized.
              </p>
              <div className="bg-amber-50/50 border border-amber-100/60 p-3 rounded-lg text-[11px] text-amber-800 space-y-1 font-semibold">
                <span className="font-bold block text-xs">🔒 Audit logged!</span>
                All notes and chat reports are saved to audit history for admin tracking.
              </div>
            </div>
          </div>

          {/* Quick Dispatches List */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <h3 className="font-semibold text-slate-900 text-xs uppercase tracking-wider text-slate-400">Quick Report Send</h3>
            <p className="text-[11px] text-slate-500 font-semibold">Click any preset to instantly type and broadcast a formatted status report to everyone.</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {quickReports.map((report, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(report.text)}
                  className="px-2.5 py-1.5 bg-indigo-50/80 hover:bg-indigo-100 active:scale-95 border border-indigo-100/80 rounded-lg text-xs font-bold text-indigo-700 transition-all text-left"
                >
                  📥 {report.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Chat Stream Window */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden min-h-[500px] max-h-[600px]">
          
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center shrink-0">
            <span className="text-sm font-bold text-slate-900">Stream History</span>
            <span className="text-slate-400 text-xs font-semibold">{messages.length} total discussion logs</span>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/20">
            {isLoadingHistory ? (
              <div className="h-full flex flex-col items-center justify-center space-y-2 text-slate-400">
                <RefreshCw size={24} className="animate-spin text-indigo-500" />
                <span className="text-xs font-bold">Syncing live discussion database...</span>
              </div>
            ) : errorText ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500 space-y-2">
                <AlertCircle size={32} className="text-rose-500" />
                <span className="text-sm font-bold">{errorText}</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-2">
                <MessageSquare size={36} className="text-slate-300" />
                <span className="text-sm font-semibold">Discussion forum has no active comments yet.</span>
                <p className="text-xs max-w-sm">Be the first to post! Say hello or send a quick report alert.</p>
              </div>
            ) : (
              displayRoots.map((msg, index) => {
                const isMe = String(msg.user_id) === String(user?.id);
                const dateStr = msg.created_at ? format(new Date(msg.created_at), 'MMM dd, h:mm a') : 'Now';
                const fullDateStr = msg.created_at ? format(new Date(msg.created_at), 'MMMM dd, yyyy, h:mm:ss a') : 'Just now';
                const hasReplies = repliesByParentId[msg.id] && repliesByParentId[msg.id].length > 0;
                
                return (
                  <div key={msg.id || index} className="space-y-3">
                    {/* Primary Root Message */}
                    <div className={`flex gap-3 max-w-[85%] group ${isMe ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}>
                      <div className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-xs font-bold ${
                        isMe ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-700'
                      }`}>
                        {msg.user_name ? msg.user_name.charAt(0) : 'U'}
                      </div>

                      <div className="space-y-1">
                        <div className={`flex items-center gap-1.5 text-[11px] ${isMe ? 'justify-end' : ''}`}>
                          <span className="font-bold text-slate-800">{msg.user_name}</span>
                          {msg.user_role === 'admin' ? (
                            <span className="text-[10px] bg-amber-50 text-amber-700 font-bold px-1 py-0.1 border border-amber-100 rounded">
                              Admin
                            </span>
                          ) : (
                            <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-1 py-0.1 border border-emerald-100 rounded">
                              Staff
                            </span>
                          )}
                          <span 
                            className="text-slate-400 text-[9px] font-medium flex items-center gap-0.5 cursor-help"
                            title={`Sent at: ${fullDateStr}`}
                          >
                            <Clock size={10} />
                            {dateStr}
                          </span>
                          
                          {isMe && (
                            <span 
                              className="flex items-center gap-0.5 ml-1 select-none"
                              title={msg.read_by_all ? `Viewed by all participants. Sent at: ${fullDateStr}` : `Delivered. Read by ${msg.read_by?.length || 1} participant(s). Sent at: ${fullDateStr}`}
                            >
                              {msg.read_by_all ? (
                                <CheckCheck size={12} className="text-sky-500 font-bold" />
                              ) : (
                                <Check size={12} className="text-slate-300" />
                              )}
                            </span>
                          )}
                          
                          {/* Reply Shortcut Button */}
                          <button
                            onClick={() => setReplyToMessage({ id: msg.id, user_name: msg.user_name, message: msg.message })}
                            className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 p-1 hover:bg-slate-100 text-slate-400 hover:text-indigo-600 rounded transition-all ml-1.5 flex items-center gap-0.5"
                            title="Reply and nest under this thread"
                          >
                            <Reply size={11} />
                            <span className="text-[9px] font-medium hidden sm:inline">Reply</span>
                          </button>
                        </div>

                        <div 
                          className={`p-3.5 rounded-2xl text-xs font-medium leading-relaxed shadow-sm cursor-help ${
                            isMe 
                              ? 'bg-indigo-600 text-white rounded-tr-none' 
                              : 'bg-white border border-slate-200 text-slate-700 rounded-tl-none'
                          }`}
                          title={`Sent at: ${fullDateStr}`}
                        >
                          {msg.message}
                        </div>
                      </div>
                    </div>

                    {/* Nested Replies */}
                    {hasReplies && (
                      <div className="space-y-2">
                        {repliesByParentId[msg.id].map((reply, rIdx) => {
                          const isReplyMe = String(reply.user_id) === String(user?.id);
                          const replyDateStr = reply.created_at ? format(new Date(reply.created_at), 'MMM dd, h:mm a') : 'Now';
                          const fullReplyDateStr = reply.created_at ? format(new Date(reply.created_at), 'MMMM dd, yyyy, h:mm:ss a') : 'Just now';
                          
                          return (
                            <div 
                              key={reply.id || `reply-${rIdx}`}
                              className={`ml-10 md:ml-12 pl-4 border-l-2 border-slate-200 flex gap-2.5 max-w-[80%] group/reply animate-in slide-in-from-left-2 duration-100 ${
                                isReplyMe ? 'ml-auto flex-row-reverse border-r-2 border-l-0 pr-4 pl-0 text-right' : ''
                              }`}
                            >
                              <div className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[10px] font-bold ${
                                isReplyMe ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-700'
                              }`}>
                                {reply.user_name ? reply.user_name.charAt(0) : 'U'}
                              </div>

                              <div className="space-y-1">
                                <div className={`flex items-center gap-1.5 text-[10px] ${isReplyMe ? 'justify-end' : ''}`}>
                                  <span className="font-bold text-slate-700">{reply.user_name}</span>
                                  {reply.user_role === 'admin' ? (
                                    <span className="text-[8px] bg-amber-50 text-amber-700 font-bold px-1 rounded border border-amber-100">
                                      Admin
                                    </span>
                                  ) : (
                                    <span className="text-[8px] bg-emerald-50 text-emerald-700 font-bold px-1 rounded border border-emerald-100">
                                      Staff
                                    </span>
                                  )}
                                  <span 
                                    className="text-slate-400 text-[8px] font-medium flex items-center gap-0.5 cursor-help"
                                    title={`Replied at: ${fullReplyDateStr}`}
                                  >
                                    <Clock size={8} />
                                    {replyDateStr}
                                  </span>

                                  {isReplyMe && (
                                    <span 
                                      className="flex items-center gap-0.5 ml-1 select-none"
                                      title={reply.read_by_all ? `Viewed by all participants. Replied at: ${fullReplyDateStr}` : `Delivered. Read by ${reply.read_by?.length || 1} participant(s). Replied at: ${fullReplyDateStr}`}
                                    >
                                      {reply.read_by_all ? (
                                        <CheckCheck size={11} className="text-sky-500 font-bold" />
                                      ) : (
                                        <Check size={11} className="text-slate-300" />
                                      )}
                                    </span>
                                  )}

                                  {/* Quick reply to thread child too */}
                                  <button
                                    onClick={() => setReplyToMessage({ id: msg.id, user_name: reply.user_name, message: reply.message })}
                                    className="opacity-70 lg:opacity-0 lg:group-hover/reply:opacity-100 p-0.5 hover:bg-slate-100 text-slate-400 hover:text-indigo-600 rounded transition-all flex items-center gap-0.5"
                                    title="Reply to this thread"
                                  >
                                    <Reply size={9} />
                                    <span className="text-[8px] font-medium">Reply</span>
                                  </button>
                                </div>

                                <div 
                                  className={`p-2.5 rounded-xl text-xs font-medium leading-relaxed shadow-sm inline-block text-left cursor-help ${
                                    isReplyMe 
                                      ? 'bg-indigo-50 text-indigo-900 border border-indigo-100/50 rounded-tr-none' 
                                      : 'bg-white border border-slate-150 text-slate-650 rounded-tl-none'
                                  }`}
                                  title={`Replied at: ${fullReplyDateStr}`}
                                >
                                  {reply.message}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Realtime typing users indicator */}
            {Object.keys(typingUsers).length > 0 && (
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600/90 animate-pulse pl-2 py-1 select-none shrink-0">
                <div className="flex gap-1 items-center">
                  <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <span>
                  {Object.values(typingUsers).map(u => u.user_name).join(', ')}{' '}
                  {Object.keys(typingUsers).length === 1 ? 'is typing...' : 'are typing...'}
                </span>
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>

          {/* Active Reply State Label Bar */}
          {replyToMessage && (
            <div className="bg-indigo-50/90 border-t border-indigo-100 px-6 py-2.5 flex items-center justify-between text-xs animate-in slide-in-from-bottom-2 duration-100 shrink-0 select-none">
              <div className="flex items-center gap-1.5 text-indigo-900 font-semibold min-w-0">
                <CornerDownRight size={14} className="text-indigo-600 shrink-0" />
                <span className="shrink-0">Replying to <strong className="text-indigo-950 font-bold">{replyToMessage.user_name}</strong>:</span>
                <span className="text-slate-500 truncate font-semibold">"{replyToMessage.message}"</span>
              </div>
              <button 
                onClick={() => setReplyToMessage(null)}
                className="p-1.5 hover:bg-indigo-100 text-indigo-600 rounded-lg transition-all active:scale-90 ml-3 shrink-0"
                title="Cancel reply thread"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Form Area */}
          <div className="p-4 border-t border-slate-100 bg-white shrink-0">
            <div className="flex gap-2">
              <input
                type="text"
                value={inputMsg}
                onChange={(e) => {
                  const val = e.target.value;
                  setInputMsg(val);
                  
                  if (val.trim() !== '') {
                    notifyTypingStatus(true);
                    
                    if (localTypingTimeoutRef.current) {
                      clearTimeout(localTypingTimeoutRef.current);
                    }
                    
                    localTypingTimeoutRef.current = setTimeout(() => {
                      notifyTypingStatus(false);
                    }, 2500);
                  } else {
                    if (localTypingTimeoutRef.current) {
                      clearTimeout(localTypingTimeoutRef.current);
                    }
                    notifyTypingStatus(false);
                  }
                }}
                onKeyDown={handleKeyPress}
                placeholder={replyToMessage ? `Write a reply to ${replyToMessage.user_name}...` : "Type your discussion comment or system notice..."}
                className="flex-1 p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs font-bold text-slate-700 placeholder-slate-400 transition-all"
                disabled={isSending}
              />
              <button
                onClick={() => handleSend()}
                disabled={!inputMsg.trim() || isSending}
                className="px-5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs flex items-center gap-2 active:scale-95 transition-all shadow-sm shadow-indigo-100"
              >
                <Send size={14} />
                {replyToMessage ? 'Reply' : 'Send'}
              </button>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
