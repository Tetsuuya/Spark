"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Mic, X } from "lucide-react";
import type { Gender, Preferences } from "@/lib/spark-call";
import { SiteHeader } from "./site-header";
import { SparkMark } from "./spark-mark";

const MAX_INTERESTS = 8;
const MAX_INTEREST_LENGTH = 24;

export interface Choices {
  gender: Gender | null;
  lookingFor: Preferences["lookingFor"];
  interests: string[];
}

interface HomeScreenProps {
  choices: Choices;
  onChange: (choices: Choices) => void;
  onStart: (preferences: Preferences) => void;
  onlineCount: number | null;
  notice: string | null;
}

export function HomeScreen({ choices, onChange, onStart, onlineCount, notice }: HomeScreenProps) {
  const [draft, setDraft] = useState("");
  const [missingGender, setMissingGender] = useState(false);
  const genderRow = useRef<HTMLDivElement>(null);

  const withDraft = () => {
    const interest = draft.trim().toLowerCase();
    const { interests } = choices;
    if (!interest || interests.includes(interest) || interests.length >= MAX_INTERESTS) return interests;
    return [...interests, interest];
  };

  const addDraft = () => {
    onChange({ ...choices, interests: withDraft() });
    setDraft("");
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const { gender, lookingFor } = choices;
    if (!gender) {
      setMissingGender(true);
      genderRow.current?.querySelector("input")?.focus();
      return;
    }
    const interests = withDraft();
    onChange({ ...choices, interests });
    onStart({ gender, lookingFor, interests });
  };

  return (
    <div className="flex min-h-dvh flex-col overflow-hidden">
      <SiteHeader onlineCount={onlineCount} />

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-12 px-5 sm:px-10 lg:px-15">
        <main className="flex w-full max-w-[740px] flex-col gap-7 pt-2 pb-7 sm:gap-9 sm:pb-14 lg:justify-center lg:pt-0 lg:pb-20">
          <div className="flex flex-col gap-3 sm:gap-[18px]">
            <h1 className="font-display text-[clamp(46px,6vw,84px)] leading-[0.98] font-extrabold tracking-[-0.02em] text-balance">
              Talk to someone you’ve never met.
            </h1>
            <p className="text-[17px] text-mist sm:text-xl">Voice only. No account, no camera, nothing recorded.</p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-1 flex-col justify-between gap-7 sm:flex-none sm:gap-9">
            <div className="flex flex-col gap-[18px]">
              <div ref={genderRow}>
                <ChoiceRow
                  label="I’m a"
                  name="gender"
                  value={choices.gender}
                  options={[
                    { value: "male", label: "man" },
                    { value: "female", label: "woman" },
                  ]}
                  onChange={(gender) => {
                    setMissingGender(false);
                    onChange({ ...choices, gender });
                  }}
                  error={missingGender ? "Pick one so we can match you." : null}
                />
              </div>

              <ChoiceRow
                label="talking to"
                name="looking-for"
                value={choices.lookingFor}
                options={[
                  { value: "any", label: "anyone" },
                  { value: "male", label: "men" },
                  { value: "female", label: "women" },
                ]}
                onChange={(lookingFor) => onChange({ ...choices, lookingFor })}
              />

              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-2.5">
                <label htmlFor="interest" className={ROW_LABEL}>
                  about
                </label>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:gap-2.5">
                  {choices.interests.map((interest) => (
                    <button
                      key={interest}
                      type="button"
                      aria-label={`Remove ${interest}`}
                      onClick={() =>
                        onChange({ ...choices, interests: choices.interests.filter((other) => other !== interest) })
                      }
                      className="flex h-[50px] items-center gap-2.5 rounded-full bg-coal px-[18px] font-display text-[19px] font-semibold hover:bg-line sm:h-[54px] sm:px-6 sm:text-[22px]"
                    >
                      {interest}
                      <X aria-hidden="true" className="size-[18px] text-mist" />
                    </button>
                  ))}
                  {choices.interests.length < MAX_INTERESTS && (
                    <input
                      id="interest"
                      type="text"
                      value={draft}
                      maxLength={MAX_INTEREST_LENGTH}
                      autoComplete="off"
                      enterKeyHint="done"
                      placeholder="Add an interest"
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if ((event.key === "Enter" || event.key === ",") && draft.trim()) {
                          event.preventDefault();
                          addDraft();
                        }
                      }}
                      className="h-[50px] w-[190px] border-b-2 border-line bg-transparent px-1 text-[19px] placeholder:text-[#a9aec4] sm:h-[54px] sm:text-xl"
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {notice && (
                <p role="status" className="max-w-[640px] rounded-2xl bg-coal px-5 py-4 leading-normal">
                  {notice}
                </p>
              )}
              <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:gap-6">
                <button
                  type="submit"
                  className="flex h-[66px] flex-none items-center justify-center gap-3.5 rounded-full bg-ember px-8 font-display text-2xl font-bold text-ink hover:bg-glow sm:h-[72px] sm:text-[26px]"
                >
                  <Mic aria-hidden="true" className="size-7" strokeWidth={2.2} />
                  Start talking
                </button>
                <p className="text-center text-sm leading-normal text-[#b9bdcf] sm:max-w-[380px] sm:text-left sm:text-[15px]">
                  We’ll ask to use your microphone. By starting, you confirm you’re 18 or older and agree to the{" "}
                  <Link href="/rules" className="text-[#ffc27a] underline hover:text-glow">
                    rules
                  </Link>
                  .
                </p>
              </div>
            </div>
          </form>
        </main>

        <div className="hidden flex-1 items-end justify-center lg:flex">
          <SparkMark className="-mb-14 w-full max-w-[560px]" />
        </div>
      </div>
    </div>
  );
}

const ROW_LABEL =
  "flex-none font-display text-xl font-semibold sm:w-[132px] sm:text-[26px] sm:leading-[54px]";

interface ChoiceRowProps<T extends string> {
  label: string;
  name: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  error?: string | null;
}

function ChoiceRow<T extends string>({ label, name, value, options, onChange, error }: ChoiceRowProps<T>) {
  const labelId = `${name}-label`;
  const errorId = `${name}-error`;

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      aria-describedby={error ? errorId : undefined}
      className="flex flex-col gap-2 sm:flex-row sm:gap-2.5"
    >
      <span id={labelId} className={ROW_LABEL}>
        {label}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:gap-2.5">
        {options.map((option) => (
          <label key={option.value} className="relative flex-1 sm:flex-none">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span className="flex h-[50px] cursor-pointer items-center justify-center rounded-full border-2 border-line px-5 font-display text-[19px] font-semibold peer-checked:border-ember peer-checked:bg-ember peer-checked:text-ink peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-glow hover:border-paper sm:h-[54px] sm:px-6 sm:text-[22px]">
              {option.label}
            </span>
          </label>
        ))}
        {error && (
          <p id={errorId} role="alert" className="w-full font-semibold text-glow sm:w-auto sm:pl-2">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
