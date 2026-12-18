
"use client";

import { useEffect, useState, useCallback } from "react";

const STORAGE_KEY = "daily_followup_shown";

function getTodayKey() {
  const now = new Date();

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

export default function useDailyFollowups() {
  const [followups, setFollowups] = useState([]);
  const [showFollowups, setShowFollowups] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState(getTodayKey);

  // Fetch follow-ups for a particular date
  const fetchFollowups = useCallback(async (date) => {
    try {
      setLoading(true);

      const response = await fetch(
        `/api/followups/today?date=${encodeURIComponent(date)}`
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        return { success: false, data: [] };
      }

      setFollowups(result.data || []);

      return {
        success: true,
        data: result.data || [],
      };
    } catch (error) {
      console.error("Follow-up error:", error);
      return { success: false, data: [] };
    } finally {
      setLoading(false);
    }
  }, []);

  // Automatic daily check
  useEffect(() => {
    async function checkDailyFollowups() {
      const today = getTodayKey();

      if (localStorage.getItem(STORAGE_KEY) === today) {
        return;
      }

      const result = await fetchFollowups(today);

      if (!result.success) return;

      localStorage.setItem(STORAGE_KEY, today);

      if (result.data.length > 0) {
        setShowFollowups(true);
      }
    }

    checkDailyFollowups();
  }, [fetchFollowups]);

  // Open popup manually
  const openFollowups = useCallback(async () => {
    setShowFollowups(true);
    await fetchFollowups(selectedDate);
  }, [fetchFollowups, selectedDate]);

  // Change date and fetch follow-ups
  const changeFollowupDate = useCallback(async (date) => {
    setSelectedDate(date);

    if (!date) return;

    await fetchFollowups(date);
  }, [fetchFollowups]);

  // Close popup
  const closeFollowups = useCallback(() => {
    setShowFollowups(false);
  }, []);

  return {
    followups,
    showFollowups,
    loading,
    selectedDate,
    openFollowups,
    closeFollowups,
    changeFollowupDate,
  };
}
