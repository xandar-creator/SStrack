import React from 'react';
import { Bell, Settings, Check, Clock, AlertTriangle, X, Shield, Volume2, Mail, MessageSquare, CheckCircle, Smartphone } from 'lucide-react';
import { cn } from '../lib/utils';
import { format } from 'date-fns';
import { useAuth } from '../contexts/AuthContext';

import { apiFetch } from '../lib/api';

export default function NotificationBell() {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState([]);
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState(null);
  const [soundStyle, setSoundStyle] = React.useState(() => {
    return localStorage.getItem('notification_sound_style') || 'role-based';
  });
  const [soundRepeat, setSoundRepeat] = React.useState(() => {
    return parseInt(localStorage.getItem('notification_sound_repeat') || '2', 10);
  });
  const [settings, setSettings] = React.useState({
    low_stock_threshold: 10,
    expiry_threshold_days: 7,
    enable_in_app: true,
    enable_email: false,
    enable_sound: true,
    enable_whatsapp: false,
    email_address: '',
    whatsapp_number: '',
    price_variance_threshold: 20
  });

  const handleImmediateSend = async (type, recipient, title, message) => {
    try {
      if (!recipient) {
        setFeedback({
          type: 'error',
          text: `No ${type} recipient configured. Please check notification settings.`
        });
        setTimeout(() => setFeedback(null), 5000);
        return;
      }

      setFeedback({
        type: 'info',
        text: `Sending instant ${type} alert to ${recipient}...`
      });

      const response = await apiFetch('/api/notifications/send-immediate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, recipient, title, message })
      });

      const data = await response.json();

      if (response.ok) {
        setFeedback({
          type: 'success',
          text: `Success! ${type === 'email' ? 'Email sent' : 'WhatsApp prepared'} for ${recipient}.`
        });
        setTimeout(() => setFeedback(null), 4000);

        // Client device redirect / payload preparation
        if (type === 'email') {
          const mailtoUrl = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent('⚠️ ' + title)}&body=${encodeURIComponent(message + "\n\nStockMaster Automated Dispatch Gateway.")}`;
          window.location.href = mailtoUrl;
        } else if (type === 'whatsapp') {
          const cleanPhone = recipient.replace(/[^\d+]/g, '');
          const waUrl = `https://api.whatsapp.com/send?phone=${encodeURIComponent(cleanPhone)}&text=${encodeURIComponent("⚠️ *STOCKMASTER INVENTORY ALERT* ⚠️\n\n*" + title + "*\n\n" + message + "\n\n_Please check the system instantly._")}`;
          window.open(waUrl, '_blank');
        }
      } else {
        setFeedback({
          type: 'error',
          text: data.error || `Failed to dispatch ${type} alert.`
        });
        setTimeout(() => setFeedback(null), 5500);
      }
    } catch (err) {
      console.error('Immediate dispatch error:', err);
      setFeedback({
        type: 'error',
        text: 'Failed to connect to communication dispatch server.'
      });
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const playNotificationSound = React.useCallback((specificStyle, specificRepeat) => {
    if (!settings.enable_sound) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const now = ctx.currentTime;
      
      const activeStyle = specificStyle || soundStyle;
      let targetPreset = activeStyle;
      if (activeStyle === 'role-based') {
        targetPreset = user?.role === 'admin' ? 'admin-crown' : 'staff-light';
      }

      const activeRepeat = specificRepeat !== undefined 
        ? specificRepeat 
        : soundRepeat;

      // Determine duration interval for each repetition sweep
      let sweepInterval = 1.0;
      if (targetPreset === 'staff-light') {
        sweepInterval = 0.6;
      } else if (targetPreset === 'ambient-bloom') {
        sweepInterval = 0.9;
      } else if (targetPreset === 'tech-radar') {
        sweepInterval = 0.75;
      } else if (targetPreset === 'admin-crown') {
        sweepInterval = 1.25;
      }

      for (let i = 0; i < activeRepeat; i++) {
        const sweepDelay = i * sweepInterval;
        const sweepTime = now + sweepDelay;

        if (targetPreset === 'admin-crown') {
          // --- 👑 Executive Crown Harmony (Polished Triad Chord with Stereo Spacing) ---
          const notes = [
            { freq: 523.25, delay: 0 },       // C5
            { freq: 659.25, delay: 0.05 },    // E5
            { freq: 783.99, delay: 0.10 },    // G5
            { freq: 1046.50, delay: 0.15 }    // C6
          ];

          notes.forEach(({ freq, delay }) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, sweepTime + delay);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            
            const noteStart = sweepTime + delay;
            gain.gain.setValueAtTime(0, now); // start quiet
            gain.gain.setValueAtTime(0, noteStart);
            gain.gain.linearRampToValueAtTime(0.08, noteStart + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.8);
            
            osc.start(noteStart);
            osc.stop(noteStart + 0.85);
          });
        } else if (targetPreset === 'staff-light') {
          // --- ✨ Modern Task Light Ripple (Gentle plucks, warm, non-fatiguing) ---
          const notes = [
            { freq: 659.25, delay: 0.02 },    // E5
            { freq: 880.00, delay: 0.08 }     // A5
          ];

          notes.forEach(({ freq, delay }) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            
            osc.type = 'triangle'; 
            osc.frequency.setValueAtTime(freq, sweepTime + delay);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            
            const noteStart = sweepTime + delay;
            gain.gain.setValueAtTime(0, now);
            gain.gain.setValueAtTime(0, noteStart);
            gain.gain.linearRampToValueAtTime(0.12, noteStart + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.3);
            
            osc.start(noteStart);
            osc.stop(noteStart + 0.35);
          });
        } else if (targetPreset === 'ambient-bloom') {
          // --- 🌊 Ambient Bloom Rise (Smooth frequency rise) ---
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          
          osc.type = 'sine';
          osc.frequency.setValueAtTime(329.63, sweepTime); // E4
          osc.frequency.exponentialRampToValueAtTime(659.25, sweepTime + 0.4); // E5
          
          osc.connect(gain);
          gain.connect(ctx.destination);
          
          gain.gain.setValueAtTime(0, now);
          gain.gain.setValueAtTime(0, sweepTime);
          gain.gain.linearRampToValueAtTime(0.12, sweepTime + 0.18);
          gain.gain.exponentialRampToValueAtTime(0.0001, sweepTime + 0.6);
          
          osc.start(sweepTime);
          osc.stop(sweepTime + 0.65);
        } else if (targetPreset === 'tech-radar') {
          // --- 📡 Futuristic Radar Ping (Sharp decay high frequency with echoes) ---
          const pingTime = 0.15;
          const echoes = [
            { vol: 0.12, t: 0, freq: 1174.66 },     // D6
            { vol: 0.04, t: 0.15, freq: 987.77 },   // B5 echo
            { vol: 0.015, t: 0.30, freq: 783.99 }   // G5 primary echo
          ];

          echoes.forEach(({ vol, t, freq }) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, sweepTime + t);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            
            const noteStart = sweepTime + t;
            gain.gain.setValueAtTime(0, now);
            gain.gain.setValueAtTime(0, noteStart);
            gain.gain.linearRampToValueAtTime(vol, noteStart + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + pingTime);
            
            osc.start(noteStart);
            osc.stop(noteStart + pingTime);
          });
        }
      }
    } catch (err) {
      console.warn('Audio synthesis failed - user session gesture may be required:', err);
    }
  }, [settings.enable_sound, soundStyle, soundRepeat, user?.role]);

  const fetchNotifications = React.useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications');
      if (!res.ok) {
        throw new Error(`Failed to fetch notifications: status ${res.status}`);
      }
      const data = await res.json();
      
      if (Array.isArray(data)) {
        setNotifications(prevNotifications => {
          const prevArray = Array.isArray(prevNotifications) ? prevNotifications : [];
          const prevIds = new Set(prevArray.filter(n => n && !n.is_read).map(n => n.id));
          const newUnread = data.filter(n => n && !n.is_read && !prevIds.has(n.id));
          
          if (newUnread.length > 0 && prevArray.length > 0) {
            playNotificationSound();
          }
          return data;
        });
      } else {
        console.warn('Notifications endpoint returned non-array data:', data);
      }
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
    }
  }, [playNotificationSound]);

  const fetchSettings = React.useCallback(async () => {
    try {
      const res = await apiFetch('/api/settings/notifications');
      if (!res.ok) {
        throw new Error(`Failed to fetch settings: status ${res.status}`);
      }
      const data = await res.json();
      if (data && typeof data === 'object' && !data.error) {
        setSettings(prevSettings => ({
          ...prevSettings,
          ...data,
          enable_in_app: !!data.enable_in_app,
          enable_email: !!data.enable_email,
          enable_whatsapp: !!data.enable_whatsapp,
          enable_sound: data.enable_sound !== undefined ? !!data.enable_sound : true
        }));
      } else {
        console.warn('Settings endpoint returned empty or error data:', data);
      }
    } catch (error) {
      console.error('Failed to fetch settings:', error);
    }
  }, []);

  React.useEffect(() => {
    fetchNotifications();
    fetchSettings();
    const interval = setInterval(fetchNotifications, 15000); // Check every 15 seconds
    return () => clearInterval(interval);
  }, [fetchNotifications, fetchSettings]);

  const markAsRead = async (id) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    fetchNotifications();
  };

  const saveSettings = async (e) => {
    e.preventDefault();
    await apiFetch('/api/settings/notifications', {
      method: 'PUT',
      body: JSON.stringify(settings)
    });
    setIsSettingsOpen(false);
    apiFetch('/api/notifications/refresh', { method: 'POST' }).then(fetchNotifications);
  };

  const unreadCount = Array.isArray(notifications) ? notifications.filter(n => n && !n.is_read).length : 0;

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 hover:bg-slate-100 rounded-lg relative transition-colors"
      >
        <Bell size={20} className="text-slate-600" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-4 h-4 bg-red-500 text-white text-[10px] font-bold flex items-center justify-center rounded-full animate-pulse">
            {unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-3 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 z-[100] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <h3 className="font-bold text-slate-900">Notifications</h3>
            <button 
              onClick={() => {
                setIsSettingsOpen(true);
                setIsOpen(false);
              }}
              className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 transition-colors"
              title="Settings"
            >
              <Settings size={16} />
            </button>
          </div>

          {feedback && (
            <div className={cn(
              "px-3 py-2 text-[11px] font-bold border-b text-center tracking-tight transition-all animate-in slide-in-from-top-1",
              feedback.type === 'success' ? "bg-emerald-50 text-emerald-700 border-emerald-100" :
              feedback.type === 'error' ? "bg-red-50 text-red-700 border-red-100" :
              "bg-indigo-50 text-indigo-700 border-indigo-100"
            )}>
              {feedback.text}
            </div>
          )}

          <div className="max-h-[400px] overflow-y-auto">
            {!Array.isArray(notifications) || notifications.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                <Bell size={32} className="mx-auto mb-2 opacity-20" />
                <p className="text-sm">No notifications yet</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {notifications.map((n) => (
                  <div 
                    key={n.id} 
                    className={cn(
                      "p-4 flex gap-3 hover:bg-slate-50 transition-colors group relative",
                      !n.is_read && "bg-indigo-50/30"
                    )}
                  >
                    <div className={cn(
                      "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                      n.type === 'low_stock' ? "bg-orange-100 text-orange-600" : 
                      n.type === 'expiring' ? "bg-red-100 text-red-600" :
                      "bg-indigo-100 text-indigo-600"
                    )}>
                      {n.type === 'low_stock' ? <Clock size={16} /> : 
                       n.type === 'expiring' ? <AlertTriangle size={16} /> :
                       <Shield size={16} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900 leading-tight">{n.title}</p>
                      <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                      <p className="text-[10px] text-slate-400 mt-1.5 flex justify-between items-center">
                        <span>{format(new Date(n.created_at), 'MMM dd, h:mm a')}</span>
                      </p>

                      {/* Urgent Send Direct Triggers */}
                      <div className="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-slate-100/80">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleImmediateSend('email', settings.email_address || 'admin@stockmaster.com', n.title, n.message);
                          }}
                          className="flex items-center gap-1 px-2 py-1 bg-indigo-50 hover:bg-indigo-100 active:scale-95 rounded text-[10px] font-bold text-indigo-600 transition-all"
                          title="Trigger instant high-priority Email Delivery"
                        >
                          <Mail size={10} />
                          Email Now
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleImmediateSend('whatsapp', settings.whatsapp_number || '+2348000000000', n.title, n.message);
                          }}
                          className="flex items-center gap-1 px-2 py-1 bg-emerald-50 hover:bg-emerald-100 active:scale-95 rounded text-[10px] font-bold text-emerald-600 transition-all"
                          title="Trigger instant WhatsApp / SMS Delivery"
                        >
                          <Smartphone size={10} />
                          WhatsApp
                        </button>
                      </div>
                    </div>
                    {!n.is_read && (
                      <button
                        onClick={() => markAsRead(n.id)}
                        className="opacity-0 group-hover:opacity-100 p-1.5 bg-white shadow-sm border border-slate-100 rounded-lg text-indigo-600 hover:bg-indigo-50 transition-all absolute right-2 top-2"
                        title="Mark as read"
                      >
                        <Check size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {isSettingsOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] md:max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h2 className="text-base md:text-lg font-bold text-slate-900">Notification Settings</h2>
              <button 
                onClick={() => setIsSettingsOpen(false)}
                className="p-2 hover:bg-slate-100 rounded-lg text-slate-400 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={saveSettings} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Low Stock Threshold</label>
                  <div className="relative">
                    <input
                      type="number"
                      value={settings.low_stock_threshold}
                      onChange={(e) => setSettings({...settings, low_stock_threshold: parseInt(e.target.value) || 0})}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-sm font-medium text-slate-600"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">units</span>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Expiry Alert Days</label>
                  <div className="relative">
                    <input
                      type="number"
                      value={settings.expiry_threshold_days}
                      onChange={(e) => setSettings({...settings, expiry_threshold_days: parseInt(e.target.value) || 0})}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-sm font-medium text-slate-600"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">days before</span>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Price Variance Threshold</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={settings.price_variance_threshold !== undefined ? settings.price_variance_threshold : 20}
                      onChange={(e) => setSettings({...settings, price_variance_threshold: parseFloat(e.target.value) || 0})}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-sm font-medium text-slate-600"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">% deviation</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 font-medium select-none leading-normal">Triggers warnings if received batch purchase price departs more than X% from existing averages.</p>
                </div>

                <div className="flex items-center justify-between py-2">
                  <div className="space-y-0.5">
                    <label className="text-sm font-semibold text-slate-700">In-App Notifications</label>
                    <p className="text-xs text-slate-500 font-medium">Show alerts in the top bar</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.enable_in_app}
                    onChange={(e) => setSettings({...settings, enable_in_app: e.target.checked})}
                    className="w-4 h-4 text-indigo-600 rounded cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between py-2 border-t border-slate-55 pt-4">
                  <div className="space-y-0.5">
                    <label className="text-sm font-semibold text-slate-700">Email Notifications</label>
                    <p className="text-xs text-slate-500 font-medium">Send alerts to your email</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.enable_email}
                    onChange={(e) => setSettings({...settings, enable_email: e.target.checked})}
                    className="w-4 h-4 text-indigo-600 rounded cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between py-2 border-t border-slate-55 pt-4">
                  <div className="space-y-0.5">
                    <label className="text-sm font-semibold text-slate-700">WhatsApp Alerts</label>
                    <p className="text-xs text-slate-500 font-medium">Direct instant alert on mobile devices</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.enable_whatsapp || false}
                    onChange={(e) => setSettings({...settings, enable_whatsapp: e.target.checked})}
                    className="w-4 h-4 text-indigo-600 rounded cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between py-2 border-t border-slate-55 pt-4">
                  <div className="space-y-0.5">
                    <label className="text-sm font-semibold text-slate-700">Sound Alerts</label>
                    <p className="text-xs text-slate-500 font-medium">Play a chime for new alerts</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.enable_sound}
                    onChange={(e) => setSettings({...settings, enable_sound: e.target.checked})}
                    className="w-4 h-4 text-indigo-600 rounded cursor-pointer"
                  />
                </div>

                {settings.enable_sound && (
                  <div className="p-3 bg-slate-50/75 border border-slate-100 rounded-xl space-y-3.5 animate-in slide-in-from-top-1 duration-200">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5 max-w-[60%]">
                        <label className="text-xs font-bold text-slate-700 block">Sound Preset</label>
                        <p className="text-[10px] text-slate-500 leading-tight">Pick a sound style for notifications</p>
                      </div>
                      <select
                        value={soundStyle}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSoundStyle(val);
                          localStorage.setItem('notification_sound_style', val);
                          // Trigger preview play
                          setTimeout(() => {
                            playNotificationSound(val);
                          }, 50);
                        }}
                        className="bg-white border border-slate-200 text-slate-700 rounded-lg p-1.5 text-xs font-semibold focus:ring-1 focus:ring-indigo-500 outline-none max-w-[150px]"
                      >
                        <option value="role-based">💻 Smart Role-Based</option>
                        <option value="admin-crown">👑 Crown Harmony (Admin)</option>
                        <option value="staff-light">✨ Task Light (Staff)</option>
                        <option value="ambient-bloom">🌊 Ambient Bloom</option>
                        <option value="tech-radar">📡 Tech Radar Ping</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-200/50 pt-2.5">
                      <div className="space-y-0.5 max-w-[60%]">
                        <label className="text-xs font-bold text-slate-700 block">Sound Repetition</label>
                        <p className="text-[10px] text-slate-500 leading-tight">Decide how many times the alert repeats</p>
                      </div>
                      <select
                        value={soundRepeat}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          setSoundRepeat(val);
                          localStorage.setItem('notification_sound_repeat', val);
                          // Trigger preview play
                          setTimeout(() => {
                            playNotificationSound(soundStyle, val);
                          }, 50);
                        }}
                        className="bg-white border border-slate-200 text-slate-700 rounded-lg p-1.5 text-xs font-semibold focus:ring-1 focus:ring-indigo-500 outline-none max-w-[150px]"
                      >
                        <option value="1">🔂 Play Once</option>
                        <option value="2">🔁 Repeat Twice (Default)</option>
                        <option value="3">🔊 Repeat 3 Times (Urgent)</option>
                        <option value="4">🚨 Repeat 4 Times (Attention)</option>
                        <option value="5">🔥 Repeat 5 Times (Max Alarm)</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/50">
                      <div className="space-y-0.5">
                        <span className="text-[10px] text-indigo-600 font-bold uppercase tracking-wider bg-indigo-50 px-1.5 py-0.5 rounded">
                          Role: {user?.role || 'staff'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          playNotificationSound(soundStyle);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95"
                      >
                        <Volume2 size={12} />
                        Test Sound
                      </button>
                    </div>
                  </div>
                )}

                {settings.enable_email && (
                  <div className="animate-in slide-in-from-top-2">
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Email Address</label>
                    <input
                      type="email"
                      required
                      value={settings.email_address || ''}
                      onChange={(e) => setSettings({...settings, email_address: e.target.value})}
                      placeholder="alerts@example.com"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-sm font-medium text-slate-600"
                    />
                  </div>
                )}

                {settings.enable_whatsapp && (
                  <div className="animate-in slide-in-from-top-2 border-t border-slate-100/60 pt-3">
                    <label className="block text-sm font-semibold text-slate-700 mb-2">WhatsApp Number</label>
                    <input
                      type="tel"
                      required
                      value={settings.whatsapp_number || ''}
                      onChange={(e) => setSettings({...settings, whatsapp_number: e.target.value})}
                      placeholder="e.g. +2348031234567"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-sm font-medium text-slate-600"
                    />
                  </div>
                )}
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition-colors text-sm active:scale-[0.98] transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-colors text-sm shadow-sm active:scale-[0.98] transition-all"
                >
                  Save Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
