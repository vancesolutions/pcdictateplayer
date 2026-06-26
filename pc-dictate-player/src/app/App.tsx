import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Download,
  Folder,
  FolderDown,
  FolderOpen,
  KeyRound,
  Lock,
  Minus,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Timer,
  X,
  Footprints,
} from "lucide-react";
import playerLogo from "@/assets/pc-dictate-player-logo.png";
import { AudioPlayer } from "@/lib/audio/player";
import {
  getApi,
  type DownloadBatchResult,
  type FootPedalBindings,
  type LocalAudioFile,
  type PlayerSettings,
} from "@/lib/electron-api";

type Modal =
  | "ftpLogin"
  | "decryptionKeys"
  | "defaultDirectory"
  | "autoDownload"
  | "footPedal"
  | null;

type PlayStatus = "idle" | "playing" | "paused";

interface PlaylistItem extends LocalAudioFile {
  id: string;
  blobUrl: string;
}

interface FileContextMenuState {
  file: PlaylistItem;
  x: number;
  y: number;
}

const MENU_TEXT_STYLE = { fontSize: "14px", fontWeight: 700 } as const;
const FILE_LIST_CELL_STYLE = { fontSize: "14px", fontWeight: 700 } as const;
const FILE_LIST_MONO_CELL_STYLE = {
  ...FILE_LIST_CELL_STYLE,
  fontFamily: "'JetBrains Mono', monospace",
} as const;
const SEEK_SECONDS = 10;

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatIpcError(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : fallback;
  return message.replace(/^Error invoking remote method '[^']+': Error: /, "");
}

function normalizePedalKey(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length === 1) return trimmed.toUpperCase();
  if (trimmed.startsWith("F") && /^F\d{1,2}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return trimmed.slice(0, 1).toUpperCase();
}

function eventMatchesPedalKey(event: KeyboardEvent, binding: string): boolean {
  const key = normalizePedalKey(binding);
  if (!key) return false;
  if (key.startsWith("F")) return event.key.toUpperCase() === key;
  return event.key.toUpperCase() === key;
}

function ModalHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07] bg-[#0f1117]/60">
      <h3 className="text-sm font-semibold tracking-wide text-[#e2e8f0]">{title}</h3>
      <button
        className="text-[#475569] hover:text-[#e2e8f0] transition-colors rounded hover:bg-white/10 p-0.5"
        onClick={onClose}
      >
        <X size={14} />
      </button>
    </div>
  );
}

function ModalFooter({ onClose, onSave, saveLabel = "Save" }: {
  onClose: () => void;
  onSave: () => void;
  saveLabel?: string;
}) {
  return (
    <div className="flex justify-end gap-2 px-4 pb-4">
      <button
        className="px-4 py-1.5 bg-[#2d3241] hover:bg-[#374151] rounded text-xs text-[#94a3b8] transition-colors"
        onClick={onClose}
      >
        Cancel
      </button>
      <button
        className="px-4 py-1.5 bg-[#4f9cf9] hover:bg-[#3b82f6] rounded text-xs text-white flex items-center gap-1.5 transition-colors"
        onClick={onSave}
      >
        <Check size={11} /> {saveLabel}
      </button>
    </div>
  );
}

function ToolBtn({
  title,
  onClick,
  disabled = false,
  active = false,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`
        w-11 h-11 rounded flex items-center justify-center border transition-all
        ${disabled
          ? "opacity-30 cursor-not-allowed border-transparent"
          : active
          ? "border-[#4f9cf9]/60 bg-[#4f9cf9]/15 hover:bg-[#4f9cf9]/25"
          : "border-white/[0.07] hover:bg-white/[0.06] hover:border-white/[0.12]"
        }
      `}
    >
      {children}
    </button>
  );
}

export default function App() {
  const [settings, setSettings] = useState<PlayerSettings | null>(null);
  const [activeModal, setActiveModal] = useState<Modal>(null);
  const [setupMenuOpen, setSetupMenuOpen] = useState(false);
  const [modalNotice, setModalNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("Ready");
  const [playlist, setPlaylist] = useState<PlaylistItem[]>([]);
  const [fileContextMenu, setFileContextMenu] = useState<FileContextMenuState | null>(null);
  const [selectedFile, setSelectedFile] = useState<PlaylistItem | null>(null);
  const [playStatus, setPlayStatus] = useState<PlayStatus>("idle");
  const [playPosition, setPlayPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [downloading, setDownloading] = useState(false);

  const [tempFtpServer, setTempFtpServer] = useState("");
  const [tempFtpLogin, setTempFtpLogin] = useState("");
  const [tempFtpPassword, setTempFtpPassword] = useState("");
  const [tempDirectory, setTempDirectory] = useState("");
  const [tempKeys, setTempKeys] = useState<string[]>([]);
  const [newKey, setNewKey] = useState("");
  const [tempAutoEnabled, setTempAutoEnabled] = useState(false);
  const [tempAutoInterval, setTempAutoInterval] = useState<5 | 15 | 30>(15);
  const [tempAutoMode, setTempAutoMode] = useState<"single" | "all">("single");
  const [tempFootPedal, setTempFootPedal] = useState<FootPedalBindings>({
    playKey: "F9",
    pauseKey: "F10",
    rewindKey: "F11",
    fastForwardKey: "F12",
  });
  const [pedableUrl, setPedableUrl] = useState("https://www.nch.com.au/footpedal/pedablesetup.exe");

  const playerRef = useRef(new AudioPlayer());
  const blobUrlsRef = useRef<string[]>([]);
  const selectedFileRef = useRef<PlaylistItem | null>(null);
  selectedFileRef.current = selectedFile;

  const refreshPlaylist = useCallback(async () => {
    const api = getApi();
    if (!api) return;

    const files = await api.listLocalFiles();
    blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    blobUrlsRef.current = [];

    const items: PlaylistItem[] = [];
    for (const file of files) {
      const buffer = await api.readLocalFile(file.filePath);
      const blobUrl = URL.createObjectURL(new Blob([buffer], { type: "audio/mpeg" }));
      blobUrlsRef.current.push(blobUrl);
      items.push({ ...file, id: file.filePath, blobUrl });
    }

    setPlaylist(items);
    setSelectedFile((current) => {
      if (!current) return null;
      return items.find((item) => item.filePath === current.filePath) ?? null;
    });
  }, []);

  const applyDownloadResult = useCallback(async (result: DownloadBatchResult) => {
    if (result.noMatchingKeyFiles.length > 0) {
      setAlertMessage("No Matching Decryption Key Found");
    }
    if (result.added.length > 0) {
      await refreshPlaylist();
      setStatusMessage(
        result.added.length === 1
          ? `Downloaded and decrypted: ${result.added[0]!.localName}`
          : `Downloaded and decrypted ${result.added.length} files`,
      );
    } else if (result.errors.length > 0) {
      setStatusMessage(result.errors[0]!);
    } else if (result.noMatchingKeyFiles.length === 0) {
      setStatusMessage("No new files downloaded.");
    }
  }, [refreshPlaylist]);

  useEffect(() => {
    void (async () => {
      const api = getApi();
      if (!api) return;
      const loaded = await api.getSettings();
      setSettings(loaded);
      setPedableUrl(await api.getPedableInstallerUrl());
      await refreshPlaylist();
    })();

    playerRef.current.setCallbacks({
      onTimeUpdate: (seconds) => setPlayPosition(Math.floor(seconds)),
      onEnded: () => {
        setPlayStatus("idle");
        setPlayPosition(Math.floor(playerRef.current.getDuration()));
      },
      onPlayStateChange: (playing) => setPlayStatus(playing ? "playing" : "paused"),
    });

    const unsubscribe = getApi()?.onDownloadResult((result) => {
      void applyDownloadResult(result);
    });

    return () => {
      playerRef.current.destroy();
      blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      unsubscribe?.();
    };
  }, [applyDownloadResult, refreshPlaylist]);

  const selectFile = useCallback((file: PlaylistItem) => {
    playerRef.current.load(file.blobUrl);
    setSelectedFile(file);
    setPlayPosition(0);
    setDuration(0);
    setPlayStatus("idle");
  }, []);

  const playFile = useCallback(async (file: PlaylistItem) => {
    playerRef.current.load(file.blobUrl);
    setSelectedFile(file);
    setPlayPosition(0);
    try {
      await playerRef.current.play();
      setDuration(Math.floor(playerRef.current.getDuration()));
      setStatusMessage(`Playing: ${file.name}`);
    } catch {
      setStatusMessage("Playback failed.");
    }
  }, []);

  const playSelected = useCallback(async () => {
    if (!selectedFile) {
      setStatusMessage("Select a file to play.");
      return;
    }
    try {
      if (playerRef.current.getDuration() === 0) {
        playerRef.current.load(selectedFile.blobUrl);
      }
      await playerRef.current.play();
      setDuration(Math.floor(playerRef.current.getDuration()));
      setStatusMessage(`Playing: ${selectedFile.name}`);
    } catch {
      setStatusMessage("Playback failed.");
    }
  }, [selectedFile]);

  const pausePlayback = useCallback(() => {
    playerRef.current.pause();
    setStatusMessage("Playback paused.");
  }, []);

  const rewindPlayback = useCallback(() => {
    if (!selectedFile) return;
    playerRef.current.seekBy(-SEEK_SECONDS);
    setPlayPosition(Math.floor(playerRef.current.getCurrentTime()));
    setStatusMessage(`Rewind ${SEEK_SECONDS}s`);
  }, [selectedFile]);

  const fastForwardPlayback = useCallback(() => {
    if (!selectedFile) return;
    playerRef.current.seekBy(SEEK_SECONDS);
    setPlayPosition(Math.floor(playerRef.current.getCurrentTime()));
    setStatusMessage(`Fast forward ${SEEK_SECONDS}s`);
  }, [selectedFile]);

  const runDownload = useCallback(async (mode: "single" | "all") => {
    const api = getApi();
    if (!api) return;
    setDownloading(true);
    try {
      const result = mode === "all" ? await api.downloadAll() : await api.downloadSingle();
      await applyDownloadResult(result);
    } catch (err) {
      setStatusMessage(formatIpcError(err, "Download failed"));
    } finally {
      setDownloading(false);
    }
  }, [applyDownloadResult]);

  const openFromLocalFolder = useCallback(async () => {
    const api = getApi();
    if (!api) return;

    try {
      const picked = await api.pickMp3Files();
      if (picked.length === 0) return;

      const newItems: PlaylistItem[] = [];
      for (const file of picked) {
        const buffer = await api.readExternalFile(file.filePath);
        const blobUrl = URL.createObjectURL(new Blob([buffer], { type: "audio/mpeg" }));
        blobUrlsRef.current.push(blobUrl);
        newItems.push({ ...file, id: file.filePath, blobUrl });
      }

      setPlaylist((prev) => {
        const existingPaths = new Set(prev.map((item) => item.filePath));
        const merged = [...prev];
        for (const item of newItems) {
          if (!existingPaths.has(item.filePath)) {
            merged.push(item);
          }
        }
        return merged.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
      });

      setStatusMessage(
        picked.length === 1
          ? `Opened: ${picked[0]!.name}`
          : `Opened ${picked.length} MP3 files`,
      );
    } catch (err) {
      setStatusMessage(formatIpcError(err, "Failed to open MP3 files"));
    }
  }, []);

  const removeFromList = useCallback((file: PlaylistItem) => {
    if (selectedFileRef.current?.id === file.id) {
      playerRef.current.stop();
      setSelectedFile(null);
      setPlayStatus("idle");
      setPlayPosition(0);
      setDuration(0);
    }
    URL.revokeObjectURL(file.blobUrl);
    blobUrlsRef.current = blobUrlsRef.current.filter((url) => url !== file.blobUrl);
    setPlaylist((prev) => prev.filter((item) => item.id !== file.id));
    setFileContextMenu(null);
    setStatusMessage(`Removed from list: ${file.name}`);
  }, []);

  useEffect(() => {
    const bindings = settings?.footPedal;
    if (!bindings) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (activeModal || alertMessage) return;
      if (eventMatchesPedalKey(event, bindings.playKey)) {
        event.preventDefault();
        void playSelected();
      } else if (eventMatchesPedalKey(event, bindings.pauseKey)) {
        event.preventDefault();
        pausePlayback();
      } else if (eventMatchesPedalKey(event, bindings.rewindKey)) {
        event.preventDefault();
        rewindPlayback();
      } else if (eventMatchesPedalKey(event, bindings.fastForwardKey)) {
        event.preventDefault();
        fastForwardPlayback();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settings, activeModal, alertMessage, playSelected, pausePlayback, rewindPlayback, fastForwardPlayback]);

  const openModal = (modal: Modal) => {
    if (!settings) return;
    setActiveModal(modal);
    setSetupMenuOpen(false);
    setModalNotice(null);
    if (modal === "ftpLogin") {
      setTempFtpServer(settings.ftpServer);
      setTempFtpLogin(settings.ftpLogin);
      setTempFtpPassword(settings.ftpPassword);
    }
    if (modal === "decryptionKeys") {
      setTempKeys([...settings.decryptionKeys]);
      setNewKey("");
    }
    if (modal === "defaultDirectory") {
      setTempDirectory(settings.defaultDirectory);
    }
    if (modal === "autoDownload") {
      setTempAutoEnabled(settings.autoDownloadEnabled);
      setTempAutoInterval(settings.autoDownloadIntervalMinutes);
      setTempAutoMode(settings.autoDownloadMode);
    }
    if (modal === "footPedal") {
      setTempFootPedal({ ...settings.footPedal });
    }
  };

  const closeModal = () => {
    setActiveModal(null);
    setModalNotice(null);
  };

  const closeAllMenus = () => {
    setSetupMenuOpen(false);
    setFileContextMenu(null);
  };

  const saveFtpLogin = async () => {
    if (!tempFtpServer.trim() || !tempFtpLogin.trim()) {
      setModalNotice({ tone: "error", text: "Enter FTP server and login ID." });
      return;
    }
    const next = await getApi()!.saveSettings({
      ftpServer: tempFtpServer,
      ftpLogin: tempFtpLogin,
      ftpPassword: tempFtpPassword,
    });
    setSettings(next);
    setStatusMessage("FTP login saved.");
    closeModal();
  };

  const saveDecryptionKeys = async () => {
    if (tempKeys.length === 0) {
      setModalNotice({ tone: "error", text: "Add at least one decryption key." });
      return;
    }
    const next = await getApi()!.saveSettings({ decryptionKeys: tempKeys });
    setSettings(next);
    setStatusMessage("Decryption keys saved.");
    closeModal();
  };

  const saveDefaultDirectory = async () => {
    const next = await getApi()!.saveSettings({ defaultDirectory: tempDirectory });
    setSettings(next);
    await refreshPlaylist();
    setStatusMessage(`Default directory set: ${tempDirectory}`);
    closeModal();
  };

  const saveAutoDownload = async () => {
    const next = await getApi()!.saveSettings({
      autoDownloadEnabled: tempAutoEnabled,
      autoDownloadIntervalMinutes: tempAutoInterval,
      autoDownloadMode: tempAutoMode,
    });
    setSettings(next);
    setStatusMessage(tempAutoEnabled ? `Auto download enabled (${tempAutoInterval} min)` : "Auto download disabled.");
    closeModal();
  };

  const saveFootPedal = async () => {
    const next = await getApi()!.saveSettings({ footPedal: tempFootPedal });
    setSettings(next);
    setStatusMessage("Foot pedal key bindings saved.");
    closeModal();
  };

  const testFtp = async () => {
    setModalNotice(null);
    try {
      await getApi()!.testFtp({
        server: tempFtpServer,
        login: tempFtpLogin,
        password: tempFtpPassword,
      });
      setModalNotice({ tone: "success", text: "FTP connection successful." });
    } catch (err) {
      setModalNotice({
        tone: "error",
        text: err instanceof Error ? err.message : "FTP connection failed",
      });
    }
  };

  const browseDirectory = async () => {
    const picked = await getApi()?.pickDirectory();
    if (picked) setTempDirectory(picked);
  };

  return (
    <div
      className="size-full flex flex-col bg-[#1a1d23] text-[#e2e8f0] overflow-hidden"
      style={{ fontFamily: "'Rajdhani', sans-serif" }}
      onClick={closeAllMenus}
    >
      <div
        className="flex items-center justify-between bg-[#0d0f14] px-3 py-1.5 border-b border-white/[0.06] flex-shrink-0"
        style={{ WebkitAppRegion: "drag" }}
      >
        <div className="flex items-center gap-[40px]">
          <img src={playerLogo} alt="PC Dictate Player" width={100} height={100} className="block" draggable={false} />
          <p
            className="text-[#94a3b8] tracking-wide leading-none"
            style={{ fontSize: "24px", WebkitAppRegion: "no-drag" }}
          >
            FROM THE CREATORS AT{" "}
            <a
              href="https://vance.solutions"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#4f9cf9] hover:text-[#3b82f6] hover:underline transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              VANCE.SOLUTIONS
            </a>
          </p>
        </div>
        <div className="flex items-center gap-0.5" style={{ WebkitAppRegion: "no-drag" }}>
          <button className="w-[42px] h-7 flex items-center justify-center text-[#475569] hover:text-[#94a3b8] hover:bg-white/[0.06] rounded" onClick={() => getApi()?.windowMinimize()}>
            <Minus size={12} />
          </button>
          <button className="w-[42px] h-7 flex items-center justify-center text-[#475569] hover:text-[#94a3b8] hover:bg-white/[0.06] rounded" onClick={() => getApi()?.windowMaximize()}>
            <Maximize2 size={10} />
          </button>
          <button className="w-[42px] h-7 flex items-center justify-center text-[#475569] hover:text-white hover:bg-red-600 rounded" onClick={() => getApi()?.windowClose()}>
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="flex items-center bg-[#13161e] border-b border-white/[0.06] px-1 flex-shrink-0 relative z-50" onClick={(e) => e.stopPropagation()}>
        <div className="relative">
          <button
            className={`flex items-center gap-1 px-3 py-1.5 tracking-wide rounded transition-colors ${
              setupMenuOpen ? "bg-[#2d3241] text-[#e2e8f0]" : "text-[#94a3b8] hover:text-[#e2e8f0] hover:bg-white/[0.05]"
            }`}
            style={MENU_TEXT_STYLE}
            onClick={(e) => {
              e.stopPropagation();
              setSetupMenuOpen(!setupMenuOpen);
            }}
          >
            Setup
            <ChevronDown size={10} className={`transition-transform ${setupMenuOpen ? "rotate-180" : ""}`} />
          </button>
          {setupMenuOpen && (
            <div className="absolute top-full left-0 mt-0.5 bg-[#1e2230] border border-white/[0.1] shadow-2xl rounded min-w-[220px]">
              {([
                { label: "FTP Server Login", modal: "ftpLogin" as Modal, icon: <Folder size={12} /> },
                { label: "Decryption Key(s)", modal: "decryptionKeys" as Modal, icon: <KeyRound size={12} /> },
                { label: "Default Directory", modal: "defaultDirectory" as Modal, icon: <Folder size={12} /> },
                { label: "Auto Download", modal: "autoDownload" as Modal, icon: <Timer size={12} /> },
                { label: "Foot Pedal Setup", modal: "footPedal" as Modal, icon: <Footprints size={12} /> },
              ]).map((item) => (
                <button
                  key={item.label}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-[#cbd5e1] hover:bg-[#2d3241] hover:text-white transition-colors text-left"
                  style={MENU_TEXT_STYLE}
                  onClick={() => openModal(item.modal)}
                >
                  <span className="text-[#4f9cf9]">{item.icon}</span>
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-[#151821] border-b border-white/[0.06] p-3 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <ToolBtn title="Play" onClick={() => void playSelected()} disabled={!selectedFile}>
            <Play size={18} className="text-green-400 ml-0.5" />
          </ToolBtn>
          <ToolBtn title="Pause" onClick={pausePlayback} disabled={!selectedFile || playStatus === "idle"} active={playStatus === "paused"}>
            <Pause size={18} className="text-[#94a3b8]" />
          </ToolBtn>
          <ToolBtn title="Rewind 10 seconds" onClick={rewindPlayback} disabled={!selectedFile}>
            <SkipBack size={18} className="text-[#4f9cf9]" />
          </ToolBtn>
          <ToolBtn title="Fast Forward 10 seconds" onClick={fastForwardPlayback} disabled={!selectedFile}>
            <SkipForward size={18} className="text-[#4f9cf9]" />
          </ToolBtn>
          <div className="w-px h-8 bg-white/[0.08] mx-1" />
          <button
            type="button"
            title="Download Single File"
            disabled={downloading}
            onClick={(e) => {
              e.stopPropagation();
              void runDownload("single");
            }}
            className={`flex items-center gap-2 px-3 h-11 rounded border transition-all text-[#cbd5e1] ${
              downloading
                ? "opacity-30 cursor-not-allowed border-transparent"
                : "border-white/[0.07] hover:bg-white/[0.06] hover:border-white/[0.12]"
            }`}
            style={MENU_TEXT_STYLE}
          >
            <Download size={18} className="text-[#4f9cf9] flex-shrink-0" />
            <span className="whitespace-nowrap">Download Single File</span>
          </button>
          <button
            type="button"
            title="Download All Files"
            disabled={downloading}
            onClick={(e) => {
              e.stopPropagation();
              void runDownload("all");
            }}
            className={`flex items-center gap-2 px-3 h-11 rounded border transition-all text-[#cbd5e1] ${
              downloading
                ? "opacity-30 cursor-not-allowed border-transparent"
                : "border-white/[0.07] hover:bg-white/[0.06] hover:border-white/[0.12]"
            }`}
            style={MENU_TEXT_STYLE}
          >
            <FolderDown size={18} className="text-[#4f9cf9] flex-shrink-0" />
            <span className="whitespace-nowrap">Download All Files</span>
          </button>
          <div className="w-px h-8 bg-white/[0.08] mx-1" />
          <button
            type="button"
            title="Open From Local Folder"
            onClick={(e) => {
              e.stopPropagation();
              void openFromLocalFolder();
            }}
            className="flex items-center gap-2 px-3 h-11 rounded border border-white/[0.07] hover:bg-white/[0.06] hover:border-white/[0.12] transition-all text-[#cbd5e1]"
            style={MENU_TEXT_STYLE}
          >
            <FolderOpen size={18} className="text-[#4f9cf9] flex-shrink-0" />
            <span className="whitespace-nowrap">Open From Local Folder</span>
          </button>
        </div>
        {selectedFile && (
          <div className="mt-3 px-2">
            <div className="flex justify-between text-[10px] text-[#475569] mb-1" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              <span>{formatTime(playPosition)}</span>
              <span>{formatTime(duration)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(1, duration)}
              value={playPosition}
              className="w-full accent-[#4f9cf9]"
              onChange={(e) => {
                const seconds = Number(e.target.value);
                playerRef.current.seek(seconds);
                setPlayPosition(seconds);
              }}
            />
          </div>
        )}
      </div>

      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-4 py-2 bg-[#0f1117] border-b border-white/[0.06] flex items-center gap-2 flex-shrink-0">
          <span className="text-[#475569] uppercase tracking-[0.15em] font-semibold" style={{ fontSize: "20px" }}>
            Decrypted Files
          </span>
          <span className="text-[10px] bg-[#2d3241] text-[#64748b] px-1.5 py-0.5 rounded">{playlist.length}</span>
        </div>
        <div className="grid px-4 py-1.5 border-b border-white/[0.06] bg-[#13161e] flex-shrink-0 text-[#475569] uppercase tracking-[0.1em]" style={{ ...FILE_LIST_CELL_STYLE, gridTemplateColumns: "2fr 1fr" }}>
          <span>Filename</span>
          <span>Modified</span>
        </div>
        <div className="flex-1 overflow-y-auto">
          {playlist.map((file) => (
            <div
              key={file.id}
              className={`grid px-4 py-2.5 border-b border-white/[0.04] cursor-pointer transition-colors ${
                selectedFile?.id === file.id ? "bg-[#1e2a3a] text-[#4f9cf9]" : "hover:bg-[#1e2230] text-[#cbd5e1]"
              }`}
              style={{ gridTemplateColumns: "2fr 1fr" }}
              onClick={() => selectFile(file)}
              onDoubleClick={() => void playFile(file)}
            >
              <span
                className="truncate pr-2"
                style={FILE_LIST_MONO_CELL_STYLE}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setFileContextMenu({ file, x: e.clientX, y: e.clientY });
                }}
              >
                {file.name}
              </span>
              <span className="truncate tabular-nums" style={FILE_LIST_MONO_CELL_STYLE}>
                {new Date(file.modifiedAt).toLocaleString()}
              </span>
            </div>
          ))}
          {playlist.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-[#2d3241]">
              <Lock size={32} className="mb-3 opacity-40" />
              <p className="text-sm">No decrypted files yet</p>
              <p className="text-xs mt-1">Download .pcd files from FTP to begin</p>
            </div>
          )}
        </div>
      </div>

      {fileContextMenu && (
        <div
          className="fixed z-[60] bg-[#1e2230] border border-white/[0.1] shadow-2xl rounded min-w-[200px] py-1"
          style={{ left: fileContextMenu.x, top: fileContextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="w-full px-3.5 py-2 text-left text-[#cbd5e1] hover:bg-[#2d3241] hover:text-white transition-colors"
            style={MENU_TEXT_STYLE}
            onClick={() => removeFromList(fileContextMenu.file)}
          >
            Remove From List
          </button>
        </div>
      )}

      <div className="flex items-center justify-between px-3 py-1 bg-[#0d0f14] border-t border-white/[0.05] text-[10px] text-[#374151] flex-shrink-0">
        <span className="text-[#4f9cf9]/70">{statusMessage}</span>
        <span>{settings?.defaultDirectory ?? ""}</span>
      </div>

      {alertMessage && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-[70] backdrop-blur-sm" onClick={() => setAlertMessage(null)}>
          <div className="bg-[#1e2230] border border-white/[0.1] rounded shadow-2xl w-full max-w-sm mx-4 p-6 text-center" onClick={(e) => e.stopPropagation()}>
            <p className="text-lg font-semibold text-[#e2e8f0] mb-4">{alertMessage}</p>
            <button className="px-4 py-2 bg-[#4f9cf9] hover:bg-[#3b82f6] rounded text-sm text-white" onClick={() => setAlertMessage(null)}>
              OK
            </button>
          </div>
        </div>
      )}

      {activeModal && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 backdrop-blur-sm" onClick={closeModal}>
          <div className="bg-[#1e2230] border border-white/[0.1] rounded shadow-[0_24px_64px_rgba(0,0,0,0.6)] w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            {activeModal === "ftpLogin" && (
              <>
                <ModalHeader title="FTP Server Login" onClose={closeModal} />
                <div className="p-4 space-y-2.5">
                  <input className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm" placeholder="FTP Server" value={tempFtpServer} onChange={(e) => setTempFtpServer(e.target.value)} />
                  <input className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm" placeholder="FTP Login ID" value={tempFtpLogin} onChange={(e) => setTempFtpLogin(e.target.value)} />
                  <input type="password" className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm" placeholder="Password" value={tempFtpPassword} onChange={(e) => setTempFtpPassword(e.target.value)} />
                  <button type="button" className="w-full py-2 rounded text-xs border border-white/[0.08] text-[#94a3b8] hover:border-[#4f9cf9]/40 hover:text-[#4f9cf9]" onClick={() => void testFtp()}>
                    Test FTP Connection
                  </button>
                  {modalNotice && <p className={`text-xs ${modalNotice.tone === "success" ? "text-green-400" : "text-red-400"}`}>{modalNotice.text}</p>}
                </div>
                <ModalFooter onClose={closeModal} onSave={() => void saveFtpLogin()} />
              </>
            )}

            {activeModal === "decryptionKeys" && (
              <>
                <ModalHeader title="Decryption Key(s)" onClose={closeModal} />
                <div className="p-4 space-y-3">
                  <p className="text-[10px] text-[#374151]">Add keys that match encryption keys embedded in .pcd files from PC Dictate.</p>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {tempKeys.map((key, index) => (
                      <div key={`${key}-${index}`} className="flex items-center justify-between px-3 py-2 bg-[#0f1117] rounded border border-white/[0.06]">
                        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}>{key}</span>
                        <button className="text-[#374151] hover:text-red-400" onClick={() => setTempKeys((prev) => prev.filter((_, i) => i !== index))}>
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      className="flex-1 bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm"
                      placeholder="Alphanumeric key"
                      value={newKey}
                      onChange={(e) => setNewKey(e.target.value.replace(/[^a-zA-Z0-9]/g, ""))}
                    />
                    <button
                      className="px-3 py-2 bg-[#4f9cf9] hover:bg-[#3b82f6] rounded text-xs text-white"
                      onClick={() => {
                        if (newKey.trim() && !tempKeys.includes(newKey.trim())) {
                          setTempKeys((prev) => [...prev, newKey.trim()]);
                          setNewKey("");
                        }
                      }}
                    >
                      Add
                    </button>
                  </div>
                </div>
                <ModalFooter onClose={closeModal} onSave={() => void saveDecryptionKeys()} />
              </>
            )}

            {activeModal === "defaultDirectory" && (
              <>
                <ModalHeader title="Default Directory" onClose={closeModal} />
                <div className="p-4 space-y-3">
                  <div className="flex gap-2">
                    <input className="flex-1 bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm" value={tempDirectory} onChange={(e) => setTempDirectory(e.target.value)} />
                    <button className="px-3 py-2 bg-[#2d3241] hover:bg-[#374151] rounded text-xs text-[#94a3b8]" onClick={() => void browseDirectory()}>
                      Browse
                    </button>
                  </div>
                  <p className="text-[10px] text-[#374151]">Only successfully decrypted files are saved here.</p>
                </div>
                <ModalFooter onClose={closeModal} onSave={() => void saveDefaultDirectory()} />
              </>
            )}

            {activeModal === "autoDownload" && (
              <>
                <ModalHeader title="Auto Download" onClose={closeModal} />
                <div className="p-4 space-y-4">
                  <label className="flex items-center gap-2 text-sm text-[#cbd5e1]">
                    <input type="checkbox" checked={tempAutoEnabled} onChange={(e) => setTempAutoEnabled(e.target.checked)} />
                    Enable automatic FTP download
                  </label>
                  <div>
                    <p className="text-[10px] text-[#475569] uppercase tracking-wider mb-2">Interval</p>
                    <div className="grid grid-cols-3 gap-2">
                      {[5, 15, 30].map((minutes) => (
                        <button
                          key={minutes}
                          className={`py-2 rounded text-xs border ${tempAutoInterval === minutes ? "bg-[#4f9cf9]/15 border-[#4f9cf9]/70 text-[#4f9cf9]" : "border-white/[0.08] text-[#64748b]"}`}
                          onClick={() => setTempAutoInterval(minutes as 5 | 15 | 30)}
                        >
                          Every {minutes} min
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#475569] uppercase tracking-wider mb-2">Download Mode</p>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { id: "single" as const, label: "Download Single File" },
                        { id: "all" as const, label: "Download All Files" },
                      ]).map((option) => (
                        <button
                          key={option.id}
                          className={`py-2 rounded text-xs border ${tempAutoMode === option.id ? "bg-[#4f9cf9]/15 border-[#4f9cf9]/70 text-[#4f9cf9]" : "border-white/[0.08] text-[#64748b]"}`}
                          onClick={() => setTempAutoMode(option.id)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <ModalFooter onClose={closeModal} onSave={() => void saveAutoDownload()} />
              </>
            )}

            {activeModal === "footPedal" && (
              <>
                <ModalHeader title="Foot Pedal Setup" onClose={closeModal} />
                <div className="p-4 space-y-3">
                  <p className="text-[10px] text-[#374151] leading-relaxed">
                    PC Dictate Player works with NCH Pedable. Install Pedable and assign each pedal to the key bindings below.
                  </p>
                  <button
                    type="button"
                    className="w-full py-2 rounded text-xs border border-[#4f9cf9]/40 text-[#4f9cf9] hover:bg-[#4f9cf9]/10"
                    onClick={() => void getApi()?.openPedableInstaller()}
                  >
                    Download Pedable Installer
                  </button>
                  <p className="text-[10px] text-[#374151] break-all">{pedableUrl}</p>
                  {([
                    ["playKey", "Play"],
                    ["pauseKey", "Pause"],
                    ["rewindKey", "Rewind 10s"],
                    ["fastForwardKey", "Fast Forward 10s"],
                  ] as const).map(([field, label]) => (
                    <div key={field}>
                      <label className="text-[10px] text-[#475569] uppercase tracking-wider block mb-1">{label} Key</label>
                      <input
                        className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm"
                        value={tempFootPedal[field]}
                        onChange={(e) =>
                          setTempFootPedal((prev) => ({
                            ...prev,
                            [field]: normalizePedalKey(e.target.value),
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
                <ModalFooter onClose={closeModal} onSave={() => void saveFootPedal()} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
