"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getErrorMessage } from "@/lib/utils";

/**
 * Loads data when the component mounts and each time key changes. While new
 * data loads, the previous data stays. Answers that arrive late are ignored.
 */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const requestRef = useRef(0);

  const reload = useCallback(async () => {
    requestRef.current += 1;
    const request = requestRef.current;
    setIsLoading(true);
    try {
      const result = await loadRef.current();
      if (request === requestRef.current) {
        setData(result);
        setError(null);
      }
    } catch (loadError) {
      if (request === requestRef.current) {
        setError(getErrorMessage(loadError));
      }
    } finally {
      if (request === requestRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: key only triggers a new load
  useEffect(() => {
    reload();
    return () => {
      requestRef.current += 1;
    };
  }, [key, reload]);

  return { data, error, isLoading, reload };
}
