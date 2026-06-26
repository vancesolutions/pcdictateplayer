import { useState, useEffect, useRef, useCallback } from "react";
import {
  Folder, Upload, List, FileText, Circle, Square,
  SkipBack, SkipForward, ChevronDown, Save, Plus, X,
  Mic, ChevronRight, Play, Pause, Check, Minus, Maximize2, Lock, Footprints,
} from "lucide-react";
import {
  AudioPlayer,
  AudioRecorder,
  browseSaveDirectory,
  formatFileSize,
  saveRecordingToDisk,
  supportsFileSystemAccess,
} from "@/lib/audio";
import { buildRecordingFilename } from "@/lib/audio/format";
import {
  closeWindow,
  getPedableInstallerUrl,
  isBrowserApp,
  isDesktopApp,
  loadAppSettings,
  maximizeWindow,
  minimizeWindow,
  openPedableInstaller,
  persistAppSettings,
  testFtpConnection,
  uploadRecordingFile,
  deleteRecordingFile,
  type FootPedalBindings,
} from "@/lib/app-platform";
import pcDictateLogo from "@/assets/pc-dictate-logo.png";

const NUM_VU_BARS = 24;

type Modal =
  | "defaultDirectory"
  | "uploadDestination"
  | "encryption"
  | "workTypes"
  | "filenameFormat"
  | "footPedal"
  | "recordNewFile"
  | null;

type UploadDest = "ftp" | null;
type RecordStatus = "idle" | "recording" | "paused";
type PlayStatus = "idle" | "playing" | "paused";

interface RecordedFile {
  id: string;
  name: string;
  filePath: string;
  workType: string;
  duration: number;
  createdAt: Date;
  size: string;
  blobUrl: string;
}

interface FileContextMenuState {
  file: RecordedFile;
  x: number;
  y: number;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const FILE_LIST_CELL_STYLE = { fontSize: "14px", fontWeight: 700 } as const;
const FILE_LIST_MONO_CELL_STYLE = {
  ...FILE_LIST_CELL_STYLE,
  fontFamily: "'JetBrains Mono', monospace",
} as const;
const MENU_TEXT_STYLE = { fontSize: "14px", fontWeight: 700 } as const;

function formatDateDisplay(date: Date): string {
  const mo = date.getMonth() + 1;
  const d = date.getDate();
  const y = date.getFullYear();
  const h = date.getHours();
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${mo}/${d}/${y} ${h}:${mi}`;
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

function ModalFooter({ onClose, onSave, saveLabel = "Save" }: { onClose: () => void; onSave: () => void; saveLabel?: string }) {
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
  title, onClick, disabled = false, active = false, children,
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
  // ── Setup state ──────────────────────────────────────────────────────
  const [defaultDirectory, setDefaultDirectory] = useState(
    isBrowserApp() ? "Not set — choose a folder in Setup" : "C:\\Recordings",
  );
  const [uploadDest, setUploadDest] = useState<UploadDest>(null);
  const [uploadModalNotice, setUploadModalNotice] = useState<{ tone: "info" | "success" | "error"; text: string } | null>(null);
  const [encryptionModalNotice, setEncryptionModalNotice] = useState<{ tone: "info" | "success" | "error"; text: string } | null>(null);
  const [ftpServer, setFtpServer] = useState("");
  const [ftpLogin, setFtpLogin] = useState("");
  const [ftpPassword, setFtpPassword] = useState("");
  const [encryptionKey, setEncryptionKey] = useState("");
  const [workTypes, setWorkTypes] = useState<string[]>([]);
  const [filenamePrefix, setFilenamePrefix] = useState("");
  const [footPedal, setFootPedal] = useState<FootPedalBindings>({
    recordKey: "F5",
    pauseRecordKey: "F6",
    stopRecordKey: "F7",
    playFromBeginningKey: "F8",
    pausePlaybackKey: "F9",
    goToEndKey: "F10",
  });
  const [pedableUrl, setPedableUrl] = useState("https://www.nch.com.au/footpedal/pedablesetup.exe");

  // ── UI state ──────────────────────────────────────────────────────────
  const [activeModal, setActiveModal] = useState<Modal>(null);
  const [setupMenuOpen, setSetupMenuOpen] = useState(false);

  // ── Temp edit state ───────────────────────────────────────────────────
  const [tempDirectory, setTempDirectory] = useState("");
  const [tempPrefix, setTempPrefix] = useState("");
  const [tempUploadDest, setTempUploadDest] = useState<UploadDest>(null);
  const [tempFtpServer, setTempFtpServer] = useState("");
  const [tempFtpLogin, setTempFtpLogin] = useState("");
  const [tempFtpPassword, setTempFtpPassword] = useState("");
  const [tempEncryptionKey, setTempEncryptionKey] = useState("");
  const [tempFootPedal, setTempFootPedal] = useState<FootPedalBindings>({
    recordKey: "F5",
    pauseRecordKey: "F6",
    stopRecordKey: "F7",
    playFromBeginningKey: "F8",
    pausePlaybackKey: "F9",
    goToEndKey: "F10",
  });

  // ── Work type creation ────────────────────────────────────────────────
  const [newWorkType, setNewWorkType] = useState("");
  const [showNewWorkTypeField, setShowNewWorkTypeField] = useState(false);

  // ── Recording state ───────────────────────────────────────────────────
  const [recordStatus, setRecordStatus] = useState<RecordStatus>("idle");
  const [selectedWorkType, setSelectedWorkType] = useState("");
  const [recordTimer, setRecordTimer] = useState(0);
  const [vuLevels, setVuLevels] = useState<number[]>(Array(NUM_VU_BARS).fill(0));
  const [pauseVisible, setPauseVisible] = useState(true);

  // ── Playback state ────────────────────────────────────────────────────
  const [playStatus, setPlayStatus] = useState<PlayStatus>("idle");
  const [playPosition, setPlayPosition] = useState(0);
  const [selectedFile, setSelectedFile] = useState<RecordedFile | null>(null);

  // ── Files ─────────────────────────────────────────────────────────────
  const [recordedFiles, setRecordedFiles] = useState<RecordedFile[]>([]);
  const [fileContextMenu, setFileContextMenu] = useState<FileContextMenuState | null>(null);

  const [statusMessage, setStatusMessage] = useState("Ready");

  const recorderRef = useRef(new AudioRecorder());
  const playerRef = useRef(new AudioPlayer());
  const blobUrlsRef = useRef<string[]>([]);
  const vuRafRef = useRef<number | null>(null);
  const pauseFlashRef = useRef<number | null>(null);
  const selectedFileRef = useRef<RecordedFile | null>(null);
  const recordStatusRef = useRef<RecordStatus>("idle");

  selectedFileRef.current = selectedFile;
  recordStatusRef.current = recordStatus;

  const persistSettings = useCallback(async (partial: Record<string, unknown>) => {
    await persistAppSettings(partial);
  }, []);

  useEffect(() => {
    void (async () => {
      const settings = await loadAppSettings();
      setDefaultDirectory(
        settings.defaultDirectory
          || (isBrowserApp()
            ? supportsFileSystemAccess()
              ? "Not set — choose a folder in Setup"
              : "Downloads folder (browser download mode)"
            : "C:\\Recordings"),
      );
      setUploadDest(settings.uploadDestination === "ftp" ? "ftp" : null);
      setFtpServer(settings.ftpServer);
      setFtpLogin(settings.ftpLogin);
      setFtpPassword(settings.ftpPassword);
      setEncryptionKey(settings.encryptionKey ?? "");
      setWorkTypes(settings.workTypes ?? []);
      setFilenamePrefix(settings.filenamePrefix ?? "");
      setFootPedal(settings.footPedal);
      setPedableUrl(getPedableInstallerUrl());
    })();

    playerRef.current.setCallbacks({
      onTimeUpdate: (seconds) => setPlayPosition(Math.floor(seconds)),
      onEnded: () => {
        const file = selectedFileRef.current;
        setPlayStatus("idle");
        setPlayPosition(file?.duration ?? 0);
      },
      onPlayStateChange: (playing) => {
        setPlayStatus(playing ? "playing" : "paused");
      },
    });

    return () => {
      playerRef.current.destroy();
      blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // ── VU meter + record timer (live from microphone) ────────────────────
  useEffect(() => {
    if (recordStatus !== "recording") {
      if (recordStatus === "idle") setVuLevels(Array(NUM_VU_BARS).fill(0));
      return;
    }

    const tick = () => {
      const recorder = recorderRef.current;
      setVuLevels(recorder.getVuLevels(NUM_VU_BARS));
      setRecordTimer(recorder.getElapsedSeconds());
      vuRafRef.current = requestAnimationFrame(tick);
    };

    vuRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (vuRafRef.current !== null) cancelAnimationFrame(vuRafRef.current);
    };
  }, [recordStatus]);

  // ── Pause flash ───────────────────────────────────────────────────────
  useEffect(() => {
    if (recordStatus === "paused") {
      pauseFlashRef.current = window.setInterval(() => {
        setPauseVisible((v) => !v);
      }, 550);
    } else {
      if (pauseFlashRef.current) clearInterval(pauseFlashRef.current);
      setPauseVisible(true);
    }
    return () => {
      if (pauseFlashRef.current) clearInterval(pauseFlashRef.current);
    };
  }, [recordStatus]);

  const selectFile = useCallback((file: RecordedFile) => {
    playerRef.current.load(file.blobUrl);
    setSelectedFile(file);
    setPlayPosition(0);
    setPlayStatus("idle");
  }, []);

  const playFile = useCallback(async (file: RecordedFile) => {
    playerRef.current.load(file.blobUrl);
    playerRef.current.seek(0);
    setSelectedFile(file);
    setPlayPosition(0);
    try {
      await playerRef.current.play();
    } catch {
      setStatusMessage("Playback failed");
    }
  }, []);

  const playFromBeginning = useCallback(async () => {
    if (!selectedFile) return;
    playerRef.current.load(selectedFile.blobUrl);
    playerRef.current.seek(0);
    setPlayPosition(0);
    try {
      await playerRef.current.play();
    } catch {
      setStatusMessage("Playback failed — select a recording first");
    }
  }, [selectedFile]);

  const togglePlayback = useCallback(async () => {
    if (!selectedFile) return;
    if (playStatus === "playing") {
      playerRef.current.pause();
      return;
    }
    try {
      if (playStatus === "idle") {
        playerRef.current.load(selectedFile.blobUrl);
      }
      await playerRef.current.play();
    } catch {
      setStatusMessage("Playback failed");
    }
  }, [playStatus, selectedFile]);

  const goToEnd = useCallback(() => {
    if (!selectedFile) return;
    playerRef.current.pause();
    playerRef.current.seek(selectedFile.duration);
    setPlayPosition(selectedFile.duration);
    setPlayStatus("idle");
  }, [selectedFile]);

  const seekPlayback = useCallback((seconds: number) => {
    playerRef.current.seek(seconds);
    setPlayPosition(Math.floor(seconds));
  }, []);

  // ── Actions ───────────────────────────────────────────────────────────
  const startRecording = async (workType: string) => {
    try {
      playerRef.current.stop();
      setPlayStatus("idle");
      await recorderRef.current.start();
      setSelectedWorkType(workType);
      setRecordStatus("recording");
      setRecordTimer(0);
      setActiveModal(null);
      setStatusMessage(`Recording — ${workType}`);
    } catch {
      setStatusMessage("Microphone access denied or unavailable");
    }
  };

  const pauseRecording = () => {
    recorderRef.current.pause();
    setRecordTimer(recorderRef.current.getElapsedSeconds());
    setRecordStatus("paused");
    setStatusMessage("Recording paused");
  };

  const resumeRecording = () => {
    recorderRef.current.resume();
    setRecordStatus("recording");
    setStatusMessage(`Recording — ${selectedWorkType}`);
  };

  const stopRecording = async () => {
    if (recordStatus === "idle") return;

    try {
      const { pcm, sampleRate, duration } = await recorderRef.current.stop();
      const saveResult = await saveRecordingToDisk(
        defaultDirectory,
        filenamePrefix,
        selectedWorkType,
        duration,
        pcm,
        sampleRate,
      );
      const filename = saveResult.filePath.split(/[\\/]/).pop() ?? "recording.mp3";
      const blob = new Blob([saveResult.mp3], { type: "audio/mpeg" });
      const blobUrl = URL.createObjectURL(blob);
      blobUrlsRef.current.push(blobUrl);

      let uploadMessage = "";
      if (saveResult.filePath && uploadDest === "ftp") {
        if (isDesktopApp()) {
          try {
            const uploadResult = await uploadRecordingFile(saveResult.filePath);
            uploadMessage = ` · ${uploadResult.message}`;
          } catch (err) {
            uploadMessage = ` · Upload failed: ${formatIpcError(err, "Unknown error")}`;
          }
        } else {
          uploadMessage = " · FTP upload requires the desktop app";
        }
      }

      const savedLabel = saveResult.mode === "downloaded" ? "Downloaded" : "Saved";

      const newFile: RecordedFile = {
        id: Date.now().toString(),
        name: filename,
        filePath: saveResult.filePath,
        workType: selectedWorkType,
        duration,
        createdAt: new Date(),
        size: formatFileSize(blob.size),
        blobUrl,
      };

      setRecordedFiles((prev) => [newFile, ...prev]);
      setRecordStatus("idle");
      setRecordTimer(0);
      setStatusMessage(`${savedLabel}: ${filename}${uploadMessage}`);
    } catch (err) {
      setRecordStatus("idle");
      setRecordTimer(0);
      setStatusMessage(err instanceof Error ? err.message : "Failed to save recording");
    }
  };

  const removeFileFromList = useCallback((file: RecordedFile) => {
    if (selectedFileRef.current?.id === file.id) {
      playerRef.current.stop();
      setSelectedFile(null);
      setPlayStatus("idle");
      setPlayPosition(0);
    }
    URL.revokeObjectURL(file.blobUrl);
    blobUrlsRef.current = blobUrlsRef.current.filter((url) => url !== file.blobUrl);
    setRecordedFiles((prev) => prev.filter((f) => f.id !== file.id));
  }, []);

  const clearFileFromWindow = useCallback((file: RecordedFile) => {
    removeFileFromList(file);
    setFileContextMenu(null);
    setStatusMessage(`Removed from list: ${file.name}`);
  }, [removeFileFromList]);

  const deleteFilePermanently = useCallback(async (file: RecordedFile) => {
    if (!file.filePath) {
      setFileContextMenu(null);
      setStatusMessage("Cannot delete — file path unavailable");
      return;
    }

    try {
      await deleteRecordingFile(file.filePath);
      removeFileFromList(file);
      setFileContextMenu(null);
      setStatusMessage(`Deleted: ${file.name}`);
    } catch (err) {
      setFileContextMenu(null);
      setStatusMessage(formatIpcError(err, "Failed to delete file"));
    }
  }, [removeFileFromList]);

  const browseDirectory = async () => {
    try {
      const picked = await browseSaveDirectory(tempDirectory || defaultDirectory);
      if (picked) {
        setTempDirectory(picked);
        setStatusMessage(`Save folder: ${picked}`);
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Could not choose folder");
    }
  };

  const openModal = (modal: Modal) => {
    setActiveModal(modal);
    setSetupMenuOpen(false);
    if (modal === "filenameFormat") setTempPrefix(filenamePrefix);
    if (modal === "defaultDirectory") setTempDirectory(defaultDirectory);
    if (modal === "uploadDestination") {
      setTempUploadDest(uploadDest);
      setTempFtpServer(ftpServer);
      setTempFtpLogin(ftpLogin);
      setTempFtpPassword(ftpPassword);
      setUploadModalNotice(null);
    }
    if (modal === "encryption") {
      setTempEncryptionKey(encryptionKey);
      setEncryptionModalNotice(null);
    }
    if (modal === "footPedal") {
      setTempFootPedal({ ...footPedal });
    }
  };

  const closeModal = () => {
    setActiveModal(null);
    setShowNewWorkTypeField(false);
    setNewWorkType("");
    setUploadModalNotice(null);
    setEncryptionModalNotice(null);
  };

  const saveWorkType = () => {
    if (newWorkType.trim()) {
      const next = [...workTypes, newWorkType.trim()];
      setWorkTypes(next);
      void persistSettings({ workTypes: next });
      setNewWorkType("");
      setShowNewWorkTypeField(false);
    }
  };

  const saveUploadDest = async () => {
    if (tempUploadDest === "ftp" && (!tempFtpServer.trim() || !tempFtpLogin.trim())) {
      setUploadModalNotice({
        tone: "error",
        text: "Enter FTP server and login ID before saving.",
      });
      return;
    }

    setUploadDest(tempUploadDest);
    setFtpServer(tempFtpServer);
    setFtpLogin(tempFtpLogin);
    setFtpPassword(tempFtpPassword);
    await persistSettings({
      uploadDestination: tempUploadDest,
      ftpServer: tempFtpServer,
      ftpLogin: tempFtpLogin,
      ftpPassword: tempFtpPassword,
    });
    setStatusMessage(
      tempUploadDest === "ftp"
        ? "Upload destination set: FTP"
        : "Upload destination cleared",
    );
    closeModal();
  };

  const saveEncryption = async () => {
    const trimmed = tempEncryptionKey.trim();
    if (trimmed && !/^[a-zA-Z0-9]+$/.test(trimmed)) {
      setEncryptionModalNotice({
        tone: "error",
        text: "Encryption key must contain letters and numbers only (no spaces or symbols).",
      });
      return;
    }

    setEncryptionKey(trimmed);
    await persistSettings({ encryptionKey: trimmed });
    setStatusMessage(
      trimmed
        ? "FTP uploads will be encrypted (.pcd)"
        : "Encryption disabled — FTP uploads will use plain MP3",
    );
    closeModal();
  };

  const saveFootPedal = async () => {
    setFootPedal(tempFootPedal);
    await persistSettings({ footPedal: tempFootPedal });
    setStatusMessage("Foot pedal key bindings saved.");
    closeModal();
  };

  const testFtp = async () => {
    if (!isDesktopApp()) {
      setUploadModalNotice({
        tone: "error",
        text: "FTP upload is available in the PC Dictate desktop app only.",
      });
      return;
    }

    setUploadModalNotice(null);
    try {
      await testFtpConnection({
        server: tempFtpServer,
        login: tempFtpLogin,
        password: tempFtpPassword,
      });
      setUploadModalNotice({ tone: "success", text: "FTP connection successful." });
    } catch (err) {
      setUploadModalNotice({
        tone: "error",
        text: err instanceof Error ? err.message : "FTP connection failed",
      });
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (activeModal || fileContextMenu) return;

      if (eventMatchesPedalKey(event, footPedal.recordKey)) {
        event.preventDefault();
        if (recordStatusRef.current === "idle") {
          openModal("recordNewFile");
        }
      } else if (eventMatchesPedalKey(event, footPedal.pauseRecordKey)) {
        event.preventDefault();
        if (recordStatusRef.current === "recording") pauseRecording();
        else if (recordStatusRef.current === "paused") resumeRecording();
      } else if (eventMatchesPedalKey(event, footPedal.stopRecordKey)) {
        event.preventDefault();
        if (recordStatusRef.current !== "idle") void stopRecording();
      } else if (eventMatchesPedalKey(event, footPedal.playFromBeginningKey)) {
        event.preventDefault();
        void playFromBeginning();
      } else if (eventMatchesPedalKey(event, footPedal.pausePlaybackKey)) {
        event.preventDefault();
        void togglePlayback();
      } else if (eventMatchesPedalKey(event, footPedal.goToEndKey)) {
        event.preventDefault();
        goToEnd();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeModal, fileContextMenu, footPedal, playFromBeginning, togglePlayback, goToEnd]);

  const closeAllMenus = () => {
    setSetupMenuOpen(false);
    setFileContextMenu(null);
  };

  const destLabel = uploadDest === "ftp" ? "FTP" : null;
  const encryptionEnabled = encryptionKey.length > 0;

  return (
    <div
      className="size-full flex flex-col bg-[#1a1d23] text-[#e2e8f0] overflow-hidden"
      style={{ fontFamily: "'Rajdhani', sans-serif" }}
      onClick={closeAllMenus}
    >
      {/* ── Title Bar ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between bg-[#0d0f14] px-3 py-1.5 border-b border-white/[0.06] flex-shrink-0" style={{ WebkitAppRegion: "drag" }}>
        <div className="flex items-center gap-[40px]">
          <img
            src={pcDictateLogo}
            alt="PC Dictate"
            width={100}
            height={100}
            className="block"
            draggable={false}
          />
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
          {isDesktopApp() && (
            <>
              <button
                className="w-[42px] h-7 flex items-center justify-center text-[#475569] hover:text-[#94a3b8] hover:bg-white/[0.06] transition-colors rounded text-sm"
                onClick={() => minimizeWindow()}
              >
                <Minus size={12} />
              </button>
              <button
                className="w-[42px] h-7 flex items-center justify-center text-[#475569] hover:text-[#94a3b8] hover:bg-white/[0.06] transition-colors rounded"
                onClick={() => maximizeWindow()}
              >
                <Maximize2 size={10} />
              </button>
              <button
                className="w-[42px] h-7 flex items-center justify-center text-[#475569] hover:text-white hover:bg-red-600 transition-colors rounded text-sm font-light"
                onClick={() => closeWindow()}
              >
                <X size={13} />
              </button>
            </>
          )}
        </div>
      </div>

      {isBrowserApp() && (
        <div className="px-3 py-1.5 bg-[#4f9cf9]/10 border-b border-[#4f9cf9]/20 text-[11px] text-[#94a3b8] flex-shrink-0">
          Browser mode — record and save locally in Chrome or Edge.
          {supportsFileSystemAccess()
            ? " Choose a save folder in Setup before recording."
            : " Recordings download as MP3 files. FTP upload requires the desktop app."}
        </div>
      )}

      {/* ── Menu Bar ──────────────────────────────────────────────────── */}
      <div
        className="flex items-center bg-[#13161e] border-b border-white/[0.06] px-1 flex-shrink-0 relative z-50"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Setup menu */}
        <div className="relative">
          <button
            className={`flex items-center gap-1 px-3 py-1.5 tracking-wide rounded transition-colors ${
              setupMenuOpen
                ? "bg-[#2d3241] text-[#e2e8f0]"
                : "text-[#94a3b8] hover:text-[#e2e8f0] hover:bg-white/[0.05]"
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
            <div className="absolute top-full left-0 mt-0.5 bg-[#1e2230] border border-white/[0.1] shadow-2xl rounded min-w-[200px]">
              {[
                { label: "Default Directory", modal: "defaultDirectory" as Modal, icon: <Folder size={12} /> },
                { label: "Upload Destination", modal: "uploadDestination" as Modal, icon: <Upload size={12} /> },
                { label: "Encryption", modal: "encryption" as Modal, icon: <Lock size={12} /> },
                { label: "Work Types", modal: "workTypes" as Modal, icon: <List size={12} /> },
                { label: "Filename Format", modal: "filenameFormat" as Modal, icon: <FileText size={12} /> },
                { label: "Foot Pedal Setup", modal: "footPedal" as Modal, icon: <Footprints size={12} /> },
              ].map((item) => (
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

      {/* ── Recording Panel ───────────────────────────────────────────── */}
      <div
        className="bg-[#151821] border-b border-white/[0.06] p-2 flex-shrink-0 relative z-10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Controls row */}
        <div className="flex items-center gap-2 mb-4">
          {/* Record */}
          <ToolBtn
            title="Record New File"
            active={recordStatus === "recording"}
            onClick={() => {
              if (recordStatus === "idle") openModal("recordNewFile");
            }}
          >
            <Circle
              size={18}
              className={`fill-red-500 text-red-500 ${recordStatus === "recording" ? "animate-pulse" : ""}`}
            />
          </ToolBtn>

          {/* Pause / Resume recording */}
          <ToolBtn
            title={recordStatus === "recording" ? "Pause Recording" : "Resume Recording"}
            disabled={recordStatus === "idle"}
            active={recordStatus === "paused"}
            onClick={() =>
              recordStatus === "recording" ? pauseRecording() : resumeRecording()
            }
          >
            {recordStatus === "paused" ? (
              <Circle size={18} className="fill-red-500 text-red-500 animate-pulse" />
            ) : (
              <div className="flex gap-[3px]">
                <div className="w-[5px] h-[16px] bg-green-400 rounded-sm" />
                <div className="w-[5px] h-[16px] bg-green-400 rounded-sm" />
              </div>
            )}
          </ToolBtn>

          {/* Stop */}
          <ToolBtn
            title="Stop Recording"
            disabled={recordStatus === "idle"}
            onClick={stopRecording}
          >
            <Square size={16} className="fill-[#94a3b8] text-[#94a3b8]" />
          </ToolBtn>

          <div className="w-px h-8 bg-white/[0.07] mx-1" />

          {/* Play from beginning */}
          <ToolBtn
            title="Play From Beginning"
            disabled={!selectedFile}
            onClick={() => void playFromBeginning()}
          >
            <SkipBack size={16} className="text-[#4f9cf9]" />
          </ToolBtn>

          {/* Pause / Resume playback */}
          <ToolBtn
            title={playStatus === "playing" ? "Pause Playback" : "Resume Playback"}
            disabled={!selectedFile}
            active={playStatus === "playing"}
            onClick={() => void togglePlayback()}
          >
            {playStatus === "playing"
              ? <Pause size={16} className="text-[#4f9cf9]" />
              : <Play size={16} className="text-[#4f9cf9]" />
            }
          </ToolBtn>

          {/* Go to end */}
          <ToolBtn
            title="Go To End"
            disabled={!selectedFile}
            onClick={goToEnd}
          >
            <SkipForward size={16} className="text-[#4f9cf9]" />
          </ToolBtn>

          {/* Spacer then timer */}
          <div className="ml-auto text-right flex-shrink-0 pointer-events-none">
            {(recordStatus === "recording" || recordStatus === "paused") && (
              <div>
                <div
                  className="text-[32px] font-bold tabular-nums leading-none text-[#4f9cf9]"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {formatTime(recordTimer)}
                </div>
                <div
                  className={`text-[10px] tracking-[0.25em] mt-1 font-semibold uppercase transition-opacity ${
                    recordStatus === "paused"
                      ? pauseVisible ? "text-amber-400 opacity-100" : "opacity-0"
                      : "text-red-400 opacity-100"
                  }`}
                >
                  {recordStatus === "paused" ? "⏸ PAUSED" : "● RECORDING"}
                </div>
                {selectedWorkType && (
                  <div className="text-[10px] text-[#475569] mt-0.5 tracking-wide">{selectedWorkType}</div>
                )}
              </div>
            )}
            {playStatus !== "idle" && selectedFile && (
              <div>
                <div
                  className="text-[32px] font-bold tabular-nums leading-none text-green-400"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {formatTime(playPosition)}{" "}
                  <span className="text-lg text-[#2d3241]">/ {formatTime(selectedFile.duration)}</span>
                </div>
                <div className="text-[10px] tracking-[0.25em] mt-1 font-semibold uppercase text-green-400">
                  {playStatus === "playing" ? "▶ PLAYING" : "⏸ PAUSED"}
                </div>
              </div>
            )}
            {recordStatus === "idle" && playStatus === "idle" && (
              <div>
                <div
                  className="text-[32px] font-bold tabular-nums leading-none text-[#2d3241]"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  00:00
                </div>
                <div className="text-[10px] tracking-[0.25em] mt-1 text-[#2d3241] uppercase">STANDBY</div>
              </div>
            )}
          </div>
        </div>

        {/* VU Meter */}
        <div className="bg-[#0a0d12] rounded border border-white/[0.06] p-1 h-[28px] flex items-end gap-[2px]">
          {vuLevels.map((level, i) => {
            const color = level > 80 ? "#ef4444" : level > 55 ? "#f59e0b" : "#22c55e";
            return (
              <div key={i} className="flex-1 flex flex-col justify-end h-full">
                <div
                  className="w-full rounded-[1px] transition-none"
                  style={{
                    height: `${Math.max(level, recordStatus === "recording" ? 3 : 0)}%`,
                    backgroundColor: color,
                    transition: "height 60ms linear",
                  }}
                />
              </div>
            );
          })}
        </div>

        {/* Playback scrub bar */}
        {selectedFile && playStatus !== "idle" && (
          <div className="mt-2">
            <div className="flex justify-between text-[10px] text-[#475569] mb-1" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              <span>{formatTime(playPosition)}</span>
              <span>{selectedFile.name.split("_").slice(-1)[0]}</span>
              <span>{formatTime(selectedFile.duration)}</span>
            </div>
            <div
              className="h-[3px] bg-[#2d3241] rounded-full overflow-hidden cursor-pointer"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = (e.clientX - rect.left) / rect.width;
                seekPlayback(Math.round(ratio * (selectedFile?.duration ?? 0)));
              }}
            >
              <div
                className="h-full bg-[#4f9cf9] rounded-full transition-all duration-500"
                style={{ width: `${(playPosition / selectedFile.duration) * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* ── File List ─────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-4 py-2 bg-[#0f1117] border-b border-white/[0.06] flex items-center gap-2 flex-shrink-0">
          <span className="text-[#475569] uppercase tracking-[0.15em] font-semibold" style={{ fontSize: "20px" }}>
            Recorded Files
          </span>
          <span className="text-[10px] bg-[#2d3241] text-[#64748b] px-1.5 py-0.5 rounded">
            {recordedFiles.length}
          </span>
          {selectedFile && (
            <span className="ml-auto text-[10px] text-[#4f9cf9] truncate max-w-xs">
              Selected: {selectedFile.name}
            </span>
          )}
        </div>

        {/* Table header */}
        <div
          className="grid px-4 py-1.5 border-b border-white/[0.06] bg-[#13161e] flex-shrink-0 text-[#475569] uppercase tracking-[0.1em]"
          style={{ ...FILE_LIST_CELL_STYLE, gridTemplateColumns: "2fr 1fr 80px 40px 1fr" }}
        >
          <span>Filename</span>
          <span>Work Type</span>
          <span>Duration</span>
          <span />
          <span>Date Created</span>
        </div>

        <div className="flex-1 overflow-y-auto">
          {recordedFiles.map((file) => (
            <div
              key={file.id}
              className={`grid px-4 py-2.5 border-b border-white/[0.04] cursor-pointer transition-colors ${
                selectedFile?.id === file.id
                  ? "bg-[#1e2a3a] text-[#4f9cf9]"
                  : "hover:bg-[#1e2230] text-[#cbd5e1]"
              }`}
              style={{ gridTemplateColumns: "2fr 1fr 80px 40px 1fr" }}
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
              <span className="truncate" style={FILE_LIST_CELL_STYLE}>
                {file.workType}
              </span>
              <span className="tabular-nums" style={FILE_LIST_MONO_CELL_STYLE}>
                {formatTime(file.duration)}
              </span>
              <span />
              <span className="truncate tabular-nums" style={FILE_LIST_MONO_CELL_STYLE}>
                {formatDateDisplay(file.createdAt)}
              </span>
            </div>
          ))}
          {recordedFiles.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-[#2d3241]">
              <Mic size={32} className="mb-3 opacity-40" />
              <p className="text-sm">No recordings yet</p>
              <p className="text-xs mt-1">Click Record to start</p>
            </div>
          )}
        </div>
      </div>

      {fileContextMenu && (
        <div
          className="fixed z-[60] bg-[#1e2230] border border-white/[0.1] shadow-2xl rounded min-w-[220px] py-1"
          style={{ left: fileContextMenu.x, top: fileContextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="w-full px-3.5 py-2 text-left text-[#cbd5e1] hover:bg-[#2d3241] hover:text-white transition-colors"
            style={MENU_TEXT_STYLE}
            onClick={() => clearFileFromWindow(fileContextMenu.file)}
          >
            Clear From Window
          </button>
          <button
            type="button"
            className="w-full px-3.5 py-2 text-left text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors"
            style={MENU_TEXT_STYLE}
            onClick={() => void deleteFilePermanently(fileContextMenu.file)}
          >
            Delete Permanently
          </button>
        </div>
      )}

      {/* ── Status Bar ───────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-3 py-1 bg-[#0d0f14] border-t border-white/[0.05] text-[10px] text-[#374151] flex-shrink-0">
        <span className="text-[#4f9cf9]/70">{statusMessage}</span>
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1">
            <Folder size={9} className="text-[#374151]" />
            <span>{defaultDirectory}</span>
          </span>
          {destLabel && (
            <span className="flex items-center gap-1 text-green-500/70">
              <Upload size={9} />
              {destLabel}
            </span>
          )}
          {encryptionEnabled && (
            <span className="flex items-center gap-1 text-amber-500/70">
              <Lock size={9} />
              Encrypted FTP
            </span>
          )}
        </div>
      </div>

      {/* ── Modals ────────────────────────────────────────────────────── */}
      {activeModal && (
        <div
          className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 backdrop-blur-sm"
          onClick={closeModal}
        >
          <div
            className="bg-[#1e2230] border border-white/[0.1] rounded shadow-[0_24px_64px_rgba(0,0,0,0.6)] w-full max-w-md mx-4"
            onClick={(e) => e.stopPropagation()}
          >

            {/* Default Directory */}
            {activeModal === "defaultDirectory" && (
              <>
                <ModalHeader title="Default Directory" onClose={closeModal} />
                <div className="p-4 space-y-3">
                  <label className="text-xs text-[#64748b] block">
                    {isBrowserApp()
                      ? "Choose a folder on this computer for saved recordings:"
                      : "Save recordings to this directory:"}
                  </label>
                  <div className="flex gap-2">
                    <input
                      className="flex-1 bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm text-[#e2e8f0] focus:outline-none focus:border-[#4f9cf9]/60 placeholder-[#374151]"
                      value={tempDirectory}
                      onChange={(e) => setTempDirectory(e.target.value)}
                      readOnly={isBrowserApp()}
                      placeholder={
                        isBrowserApp()
                          ? "Use Browse to choose a folder"
                          : "e.g. C:\\Recordings or \\\\server\\share"
                      }
                      style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}
                    />
                    <button
                      type="button"
                      className="px-3 py-2 bg-[#2d3241] hover:bg-[#374151] rounded text-xs flex items-center gap-1.5 text-[#94a3b8] transition-colors"
                      onClick={() => void browseDirectory()}
                    >
                      <Folder size={12} /> Browse
                    </button>
                  </div>
                  <p className="text-[10px] text-[#374151]">
                    {isBrowserApp()
                      ? supportsFileSystemAccess()
                        ? "Chrome and Edge can save MP3 files directly to a folder you choose. Other browsers download recordings instead."
                        : "This browser will download MP3 files when you stop recording."
                      : "Recordings are saved automatically as MP3 files to this folder when you stop recording."}
                  </p>
                </div>
                <ModalFooter
                  onClose={closeModal}
                  onSave={() => {
                    setDefaultDirectory(tempDirectory);
                    void persistSettings({ defaultDirectory: tempDirectory });
                    setStatusMessage(`Directory set: ${tempDirectory}`);
                    closeModal();
                  }}
                />
              </>
            )}

            {/* Upload Destination */}
            {activeModal === "uploadDestination" && (
              <>
                <ModalHeader title="Upload Destination" onClose={closeModal} />
                <div className="p-4 space-y-4">
                  {isBrowserApp() && (
                    <p className="text-xs text-amber-400/90 border border-amber-500/20 bg-amber-500/10 rounded px-3 py-2">
                      FTP upload is only available in the PC Dictate desktop app. Settings here are saved for when you use the desktop version.
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { id: null, label: "None" },
                      { id: "ftp" as const, label: "FTP" },
                    ]).map((dest) => (
                      <button
                        key={dest.label}
                        className={`py-2.5 rounded text-xs border font-semibold tracking-wide transition-all ${
                          tempUploadDest === dest.id
                            ? "bg-[#4f9cf9]/15 border-[#4f9cf9]/70 text-[#4f9cf9]"
                            : "border-white/[0.08] text-[#64748b] hover:border-white/[0.15] hover:text-[#94a3b8]"
                        }`}
                        onClick={() => setTempUploadDest(dest.id)}
                      >
                        {dest.label}
                      </button>
                    ))}
                  </div>

                  {tempUploadDest === "ftp" && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="text-[10px] text-[#475569] uppercase tracking-wider block mb-1">FTP Server</label>
                        <input
                          className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm text-[#e2e8f0] focus:outline-none focus:border-[#4f9cf9]/60 placeholder-[#374151]"
                          placeholder="ftp.yourserver.com"
                          value={tempFtpServer}
                          onChange={(e) => setTempFtpServer(e.target.value)}
                          style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-[#475569] uppercase tracking-wider block mb-1">FTP Login ID</label>
                        <input
                          className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm text-[#e2e8f0] focus:outline-none focus:border-[#4f9cf9]/60 placeholder-[#374151]"
                          placeholder="username"
                          value={tempFtpLogin}
                          onChange={(e) => setTempFtpLogin(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-[#475569] uppercase tracking-wider block mb-1">Password</label>
                        <input
                          type="password"
                          className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm text-[#e2e8f0] focus:outline-none focus:border-[#4f9cf9]/60"
                          placeholder="••••••••••"
                          value={tempFtpPassword}
                          onChange={(e) => setTempFtpPassword(e.target.value)}
                        />
                      </div>
                      <p className="text-[10px] text-[#374151]">
                        Passive FTP · Port 21
                      </p>
                      <button
                        type="button"
                        className="w-full py-2 rounded text-xs border border-white/[0.08] text-[#94a3b8] hover:border-[#4f9cf9]/40 hover:text-[#4f9cf9] transition-colors"
                        onClick={() => void testFtp()}
                      >
                        Test FTP Connection
                      </button>
                    </div>
                  )}

                  {!tempUploadDest && (
                    <p className="text-xs text-[#374151] text-center py-2">
                      Select FTP to upload copies of recordings after each save, or None to save locally only.
                    </p>
                  )}

                  {uploadModalNotice && (
                    <p
                      className={`text-xs rounded border px-3 py-2 ${
                        uploadModalNotice.tone === "success"
                          ? "text-green-400 border-green-500/30 bg-green-500/10"
                          : uploadModalNotice.tone === "error"
                          ? "text-red-400 border-red-500/30 bg-red-500/10"
                          : "text-[#94a3b8] border-white/[0.08] bg-white/[0.03]"
                      }`}
                    >
                      {uploadModalNotice.text}
                    </p>
                  )}
                </div>
                <ModalFooter onClose={closeModal} onSave={() => void saveUploadDest()} />
              </>
            )}

            {/* Encryption */}
            {activeModal === "encryption" && (
              <>
                <ModalHeader title="Encryption" onClose={closeModal} />
                <div className="p-4 space-y-3">
                  <label className="text-xs text-[#64748b] block">
                    Alphanumeric encryption key for FTP uploads:
                  </label>
                  <input
                    type="text"
                    className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm text-[#e2e8f0] focus:outline-none focus:border-[#4f9cf9]/60 placeholder-[#374151]"
                    placeholder="Enter letters and numbers only"
                    value={tempEncryptionKey}
                    onChange={(e) => setTempEncryptionKey(e.target.value.replace(/[^a-zA-Z0-9]/g, ""))}
                    style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}
                    autoFocus
                  />
                  <p className="text-[10px] text-[#374151] leading-relaxed">
                    FTP uploads are encrypted by default. Recordings are still saved locally as MP3. Before FTP upload,
                    the file is encrypted and uploaded with a <span className="text-[#64748b]">.pcd</span> suffix
                    (e.g. <span className="text-[#64748b]">recording.mp3.pcd</span>). The key is embedded in each
                    encrypted file for use by the companion PC Dictate player.
                  </p>
                  <p className="text-[10px] text-[#374151]">
                    Change the key below as needed. Clear the field and save to upload plain MP3 files instead.
                  </p>
                  {encryptionModalNotice && (
                    <p
                      className={`text-xs rounded border px-3 py-2 ${
                        encryptionModalNotice.tone === "success"
                          ? "text-green-400 border-green-500/30 bg-green-500/10"
                          : encryptionModalNotice.tone === "error"
                          ? "text-red-400 border-red-500/30 bg-red-500/10"
                          : "text-[#94a3b8] border-white/[0.08] bg-white/[0.03]"
                      }`}
                    >
                      {encryptionModalNotice.text}
                    </p>
                  )}
                </div>
                <ModalFooter onClose={closeModal} onSave={() => void saveEncryption()} />
              </>
            )}

            {/* Work Types */}
            {activeModal === "workTypes" && (
              <>
                <ModalHeader title="Work Types" onClose={closeModal} />
                <div className="p-4">
                  <div className="space-y-1.5 max-h-52 overflow-y-auto mb-4 pr-1">
                    {workTypes.map((wt, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between px-3 py-2 bg-[#0f1117] rounded border border-white/[0.06] group"
                      >
                        <span className="text-sm text-[#cbd5e1]">{wt}</span>
                        <button
                          className="text-[#374151] hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"
                          onClick={() => {
                            const next = workTypes.filter((_, idx) => idx !== i);
                            setWorkTypes(next);
                            void persistSettings({ workTypes: next });
                          }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                    {workTypes.length === 0 && (
                      <p className="text-xs text-[#374151] text-center py-3">No work types yet.</p>
                    )}
                  </div>

                  {showNewWorkTypeField ? (
                    <div className="flex gap-2">
                      <input
                        className="flex-1 bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm text-[#e2e8f0] focus:outline-none focus:border-[#4f9cf9]/60 placeholder-[#374151]"
                        placeholder="Work type name (max 25 chars)"
                        maxLength={25}
                        value={newWorkType}
                        onChange={(e) => setNewWorkType(e.target.value.replace(/[^a-zA-Z0-9 ]/g, ""))}
                        onKeyDown={(e) => e.key === "Enter" && saveWorkType()}
                        autoFocus
                      />
                      <button
                        className="px-3 py-2 bg-[#4f9cf9] hover:bg-[#3b82f6] rounded text-xs text-white flex items-center gap-1.5 transition-colors"
                        onClick={saveWorkType}
                      >
                        <Save size={11} /> Save
                      </button>
                    </div>
                  ) : (
                    <button
                      className="w-full py-2.5 border border-dashed border-white/[0.1] hover:border-[#4f9cf9]/40 rounded text-xs text-[#475569] hover:text-[#4f9cf9] flex items-center justify-center gap-1.5 transition-colors"
                      onClick={() => setShowNewWorkTypeField(true)}
                    >
                      <Plus size={12} /> Create New Work Type
                    </button>
                  )}
                </div>
                <div className="flex justify-end px-4 pb-4">
                  <button
                    className="px-4 py-1.5 bg-[#2d3241] hover:bg-[#374151] rounded text-xs text-[#94a3b8] transition-colors"
                    onClick={closeModal}
                  >
                    Done
                  </button>
                </div>
              </>
            )}

            {/* Filename Format */}
            {activeModal === "filenameFormat" && (
              <>
                <ModalHeader title="Filename Format" onClose={closeModal} />
                <div className="p-4 space-y-4">
                  <div>
                    <label className="text-[10px] text-[#475569] uppercase tracking-wider block mb-1.5">
                      Filename Prefix <span className="text-[#374151] normal-case">(max 25 characters)</span>
                    </label>
                    <input
                      className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm text-[#e2e8f0] focus:outline-none focus:border-[#4f9cf9]/60 placeholder-[#374151]"
                      placeholder="e.g. MyDictation"
                      maxLength={25}
                      value={tempPrefix}
                      onChange={(e) => setTempPrefix(e.target.value.replace(/[^a-zA-Z0-9]/g, ""))}
                    />
                  </div>
                  <div className="bg-[#0f1117] rounded border border-white/[0.06] p-3 space-y-2">
                    <p className="text-[10px] text-[#374151] uppercase tracking-wider">Preview</p>
                    <p
                      className="text-xs text-[#4f9cf9] break-all leading-relaxed"
                      style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    >
                      {buildRecordingFilename(tempPrefix || "PCDictate", "GeneralNotes", 225, new Date(2026, 5, 24, 14, 30))}
                    </p>
                    <p className="text-[10px] text-[#374151] pt-1 border-t border-white/[0.05]">
                      Format: Prefix_WorkType_Month_Day_Year_HMMap_Secondssecs.mp3 (22050 Hz, 96 kbps mono).
                      Time uses 12-hour format with a or p suffix (e.g. 230p = 2:30 PM).
                    </p>
                  </div>
                </div>
                <ModalFooter
                  onClose={closeModal}
                  onSave={() => {
                    setFilenamePrefix(tempPrefix);
                    void persistSettings({ filenamePrefix: tempPrefix });
                    setStatusMessage(`Filename prefix set: ${tempPrefix}`);
                    closeModal();
                  }}
                />
              </>
            )}

            {/* Foot Pedal Setup */}
            {activeModal === "footPedal" && (
              <>
                <ModalHeader title="Foot Pedal Setup" onClose={closeModal} />
                <div className="p-4 space-y-3">
                  <p className="text-[10px] text-[#374151] leading-relaxed">
                    PC Dictate works with NCH Pedable. Install Pedable and assign each pedal to the key bindings below.
                  </p>
                  <button
                    type="button"
                    className="w-full py-2 rounded text-xs border border-[#4f9cf9]/40 text-[#4f9cf9] hover:bg-[#4f9cf9]/10"
                    onClick={() => openPedableInstaller()}
                  >
                    Download Pedable Installer
                  </button>
                  <p className="text-[10px] text-[#374151] break-all">{pedableUrl}</p>
                  {([
                    ["recordKey", "Record New File"],
                    ["pauseRecordKey", "Pause / Resume Recording"],
                    ["stopRecordKey", "Stop Recording"],
                    ["playFromBeginningKey", "Play From Beginning"],
                    ["pausePlaybackKey", "Pause / Resume Playback"],
                    ["goToEndKey", "Go To End"],
                  ] as const).map(([field, label]) => (
                    <div key={field}>
                      <label className="text-[10px] text-[#475569] uppercase tracking-wider block mb-1">
                        {label} Key
                      </label>
                      <input
                        className="w-full bg-[#0f1117] border border-white/[0.08] rounded px-3 py-2 text-sm text-[#e2e8f0] focus:outline-none focus:border-[#4f9cf9]/60"
                        value={tempFootPedal[field]}
                        onChange={(e) =>
                          setTempFootPedal((prev) => ({
                            ...prev,
                            [field]: normalizePedalKey(e.target.value),
                          }))
                        }
                        style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}
                      />
                    </div>
                  ))}
                </div>
                <ModalFooter onClose={closeModal} onSave={() => void saveFootPedal()} />
              </>
            )}

            {/* Record New File — work type selector */}
            {activeModal === "recordNewFile" && (
              <>
                <ModalHeader title="Select Work Type" onClose={closeModal} />
                <div className="p-4">
                  <p className="text-xs text-[#475569] mb-3">
                    Select a work type — recording begins immediately.
                  </p>
                  {workTypes.length === 0 ? (
                    <div className="py-4 text-center">
                      <p className="text-xs text-amber-400">No work types configured.</p>
                      <p className="text-xs text-[#374151] mt-1">Go to Setup → Work Types to add some.</p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {workTypes.map((wt, i) => (
                        <button
                          key={i}
                          className="w-full flex items-center gap-3 px-4 py-3 bg-[#0f1117] hover:bg-[#1a2234] border border-white/[0.06] hover:border-[#4f9cf9]/30 rounded text-sm text-[#cbd5e1] hover:text-white transition-all group"
                          onClick={() => void startRecording(wt)}
                        >
                          <Circle size={10} className="fill-red-500 text-red-500 group-hover:animate-pulse flex-shrink-0" />
                          <span>{wt}</span>
                          <ChevronRight size={12} className="ml-auto text-[#374151] group-hover:text-[#4f9cf9] transition-colors" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex justify-end px-4 pb-4">
                  <button
                    className="px-4 py-1.5 bg-[#2d3241] hover:bg-[#374151] rounded text-xs text-[#94a3b8] transition-colors"
                    onClick={closeModal}
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
