"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CallScreen } from "@/components/call-screen";
import { HomeScreen, type Choices } from "@/components/home-screen";
import { SearchingScreen } from "@/components/searching-screen";
import { INITIAL_STATE, SparkCall } from "@/lib/spark-call";

const TITLE = "Spark - Voice Chat";

export default function Home() {
  const [spark] = useState(() => new SparkCall());
  const call = useSyncExternalStore(spark.subscribe, spark.getSnapshot, () => INITIAL_STATE);
  const [choices, setChoices] = useState<Choices>({ gender: null, lookingFor: "any", interests: [] });
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    spark.connect();
    return () => spark.dispose();
  }, [spark]);

  useEffect(() => {
    if (audio.current) audio.current.srcObject = call.remoteStream;
  }, [call.remoteStream]);

  // Lets people waiting in another tab see that someone has joined.
  useEffect(() => {
    document.title = call.phase === "live" ? "You’re live - Spark" : TITLE;
    return () => {
      document.title = TITLE;
    };
  }, [call.phase]);

  return (
    <>
      {call.phase === "idle" ? (
        <HomeScreen
          choices={choices}
          onChange={setChoices}
          onStart={(preferences) => void spark.start(preferences)}
          onlineCount={call.onlineCount}
          notice={call.notice}
        />
      ) : call.phase === "live" ? (
        <CallScreen
          call={call}
          onToggleMute={() => spark.toggleMute()}
          onNext={() => spark.next()}
          onEnd={() => spark.stop()}
          onReport={() => spark.report()}
          onSend={(text) => spark.sendChat(text)}
        />
      ) : (
        <SearchingScreen
          phase={call.phase}
          interests={choices.interests}
          localStream={call.localStream}
          onStop={() => spark.stop()}
          onRestart={() => spark.restart()}
        />
      )}
      <audio ref={audio} autoPlay />
    </>
  );
}
