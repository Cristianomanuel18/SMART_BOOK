import React, { useState, useEffect, useCallback } from "react";
import {
    LiveKitRoom,
    RoomAudioRenderer,
    useLocalParticipant,
    useParticipants,
    useTracks,
    useRoomContext,
    ParticipantTile
} from "@livekit/components-react";

import { Track } from "livekit-client";

import "@livekit/components-styles";
import "./ChamadaLiveKit.css";

function ParticipantesChamada({ tipo }) {
    const participantes = useParticipants();
    const tracks = useTracks([Track.Source.Camera]);

    if (tipo === "audio") {
        return (
            <div className="sb-call-audio-participants">
                {participantes.map((p) => (
                    <div className="sb-call-person" key={p.identity}>
                        <div className="sb-call-avatar">
                            {(p.name || p.identity || "U")
                                .slice(0, 1)
                                .toUpperCase()}
                        </div>

                        <strong>{p.name || p.identity}</strong>

                        <span>
                            {p.isSpeaking ? "A falar..." : "Ligado"}
                        </span>
                    </div>
                ))}
            </div>
        );
    }

    return (
        <div className="sb-call-video-grid">
            {tracks.map((track) => (
                <div className="sb-call-video-tile" key={track.publication?.trackSid || track.participant.identity}>
                    <ParticipantTile trackRef={track} />
                    <span>
                        {track.participant.name || track.participant.identity}
                    </span>
                </div>
            ))}

            {tracks.length === 0 && (
                <div className="sb-call-video-waiting">
                    A aguardar imagem da câmara...
                </div>
            )}
        </div>
    );
}

function ControlosChamada({ tipo, onFechar }) {
    const { localParticipant, isMicrophoneEnabled, isCameraEnabled } =
        useLocalParticipant();

    const room = useRoomContext();

    const [aTerminar, setATerminar] = useState(false);
    const [erro, setErro] = useState("");

    const alternarMicrofone = async () => {
        try {
            await localParticipant.setMicrophoneEnabled(
                !isMicrophoneEnabled
            );
        } catch (e) {
            setErro("Não foi possível ativar o microfone. Verifica as permissões.");
        }
    };

    const alternarCamera = async () => {
        try {
            await localParticipant.setCameraEnabled(!isCameraEnabled);
        } catch (e) {
            setErro("Não foi possível ativar a câmara. Verifica as permissões.");
        }
    };

    const terminar = async () => {
        if (aTerminar) return;

        setATerminar(true);

        try {
            await onFechar?.();
        } finally {
            await room.disconnect();
        }
    };

    return (
        <>
            {erro && (
                <div className="sb-call-error">
                    {erro}
                </div>
            )}

            <div className="sb-call-controls">
                <button
                    type="button"
                    onClick={alternarMicrofone}
                    className={isMicrophoneEnabled ? "" : "desativado"}
                    title="Ativar ou desligar microfone"
                >
                    {isMicrophoneEnabled ? "🎙 Microfone" : "🔇 Microfone"}
                </button>

                {tipo === "video" && (
                    <button
                        type="button"
                        onClick={alternarCamera}
                        className={isCameraEnabled ? "" : "desativado"}
                        title="Ativar ou desligar câmara"
                    >
                        {isCameraEnabled ? "📹 Câmara" : "🚫 Câmara"}
                    </button>
                )}

                <button
                    type="button"
                    onClick={terminar}
                    disabled={aTerminar}
                    className="sb-call-end"
                >
                    {aTerminar ? "A terminar..." : "☎ Terminar chamada"}
                </button>
            </div>
        </>
    );
}

function SalaChamada({ chamada, onFechar, tipo }) {
    const participantes = useParticipants();

    const [estado, setEstado] = useState("A ligar...");
    const [erro, setErro] = useState("");

    const aoLigar = useCallback(() => {
        setEstado("Ligado");
    }, []);

    const aoDesligar = useCallback(() => {
        setEstado("Ligação terminada");
    }, []);

    const aoErro = useCallback((e) => {
        console.error("[SMART BOOK] LiveKit:", e);
        setErro("Ocorreu um problema na ligação. Verifica a rede e as permissões.");
    }, []);

    useEffect(() => {
        return () => {
            console.log("[SMART BOOK] Sala de chamada encerrada.");
        };
    }, []);

    return (
        <div className={`sb-call-room sb-call-${tipo}`}>
            <header className="sb-call-header">
                <div>
                    <span className="sb-call-brand">SMART BOOK</span>
                    <h2>
                        {tipo === "audio" ? "Chamada de áudio" : "Chamada de vídeo"}
                    </h2>
                </div>

                <div className="sb-call-connection">
                    <span className="sb-call-indicator" />
                    {estado}
                </div>
            </header>

            {erro && (
                <div className="sb-call-error">
                    {erro}
                </div>
            )}

            <div className="sb-call-content">
                <ParticipantesChamada tipo={tipo} />
            </div>

            <div className="sb-call-participant-count">
                {participantes.length} participante(s) na sala
            </div>

            <ControlosChamada
                tipo={tipo}
                onFechar={onFechar}
            />

            <RoomAudioRenderer />
        </div>
    );
}

export default function ChamadaLiveKit({
    chamada,
    token,
    onFechar
}) {
    const [erro, setErro] = useState("");

    const url = chamada?.livekit_url;
    const tokenFinal = token || chamada?.token;
    const tipo = chamada?.tipo || chamada?.modalidade || "video";

    if (!url || !tokenFinal) {
        return (
            <div className="sb-call-error sb-call-error-screen">
                Não foi possível iniciar a chamada: faltam os dados de ligação.
                <button type="button" onClick={onFechar}>
                    Fechar
                </button>
            </div>
        );
    }

    return (
        <div className="sb-call-overlay">
            <LiveKitRoom
                serverUrl={url}
                token={tokenFinal}
                connect={true}
                audio={true}
                video={tipo === "video"}
                onConnected={() => console.log("[SMART BOOK] Ligação LiveKit estabelecida.")}
                onDisconnected={() => console.log("[SMART BOOK] Desligado da sala LiveKit.")}
                onError={(e) => {
                    console.error("[SMART BOOK] Erro LiveKit:", e);
                    setErro("Não foi possível estabelecer a ligação LiveKit.");
                }}
                data-lk-theme="default"
            >
                {erro ? (
                    <div className="sb-call-error sb-call-error-screen">
                        {erro}
                        <button type="button" onClick={onFechar}>
                            Fechar
                        </button>
                    </div>
                ) : (
                    <SalaChamada
                        chamada={chamada}
                        tipo={tipo}
                        onFechar={onFechar}
                    />
                )}
            </LiveKitRoom>
        </div>
    );
}