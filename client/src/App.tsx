import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearAccount,
  clearSyncCursor,
  getHiddenPeople,
  getSavedAccount,
  saveAccount,
  saveHiddenPeople,
  type Account,
  type User,
} from "./account";
import * as api from "./api";
import * as storage from "./storage";
import { sync } from "./sync";
import { claimAnonymousTodoLists, countAnonymousTodoLists } from "./todoSync";
import { AdminPage } from "./components/AdminPage";
import { AdminSuggestionsPage } from "./components/AdminSuggestionsPage";
import { BottomNav, type Page } from "./components/BottomNav";
import { DateStrip } from "./components/DateStrip";
import { DayView } from "./components/DayView";
import { EventForm } from "./components/EventForm";
import { Header, loadCalendarView, saveCalendarView, type CalendarView } from "./components/Header";
import { HomePage } from "./components/HomePage";
import { MigratePrompt } from "./components/MigratePrompt";
import { MonthView } from "./components/MonthView";
import { PeoplePage } from "./components/PeoplePage";
import { PlusIcon } from "./components/Icons";
import { ProfilePage } from "./components/ProfilePage";
import { RepeatChoiceSheet } from "./components/RepeatChoiceSheet";
import { SettingsPage } from "./components/SettingsPage";
import { SuggestFeaturePage } from "./components/SuggestFeaturePage";
import { SharedEventSheet } from "./components/SharedEventSheet";
import { TodoPage } from "./components/TodoPage";
import {
  addDays,
  addMonths,
  minutesToTime,
  monthGridDays,
  timeToMinutes,
  todayKey,
} from "./dateUtils";
import { registerPush, unregisterPush } from "./notifications";
import type { CalendarEvent, EventInput, RepeatScope } from "./types";

/**
 * What the event form is doing: closed, creating a new event, or editing one.
 * A new event made by tapping an empty hour starts at that hour.
 */
type FormState =
  | { mode: "closed" }
  | { mode: "create"; startHour?: number }
  | { mode: "edit"; event: CalendarEvent };

/** A repeating event that was dragged to a new time, waiting for the user to pick which days move. */
interface PendingMove {
  event: CalendarEvent;
  /** The event's details with the new times. */
  input: EventInput;
}

/** The last minute of the day, as late as an event can end. */
const END_OF_DAY_MINUTES = 23 * 60 + 59;

/**
 * Starting values for a new event, one hour long. It starts at `startHour` when given,
 * otherwise at the next full hour on the selected day.
 */
function newEventDefaults(date: string, startHour?: number): EventInput {
  // Keep the default event inside the day.
  const nextHour = Math.min(date === todayKey() ? new Date().getHours() + 1 : 9, 22);
  const startMinutes = (startHour ?? nextHour) * 60;

  return {
    title: "",
    date,
    startTime: minutesToTime(startMinutes),
    // An event at 11 PM ends at 11:59 PM, since the day has no 24:00.
    endTime: minutesToTime(Math.min(startMinutes + 60, END_OF_DAY_MINUTES)),
    repeat: "none",
  };
}

/** The form's starting values for an event opened from `date`. */
function editValues(event: CalendarEvent, date: string): EventInput {
  return {
    title: event.title,
    // A repeating event is edited from the day it was opened on, not the day it started.
    date,
    startTime: event.startTime,
    endTime: event.endTime,
    repeat: event.repeat,
    repeatDays: event.repeatDays,
    repeatInterval: event.repeatInterval,
    color: event.color,
  };
}

export function App() {
  const [page, setPage] = useState<Page>("calendar");
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [view, setView] = useState<CalendarView>(loadCalendarView);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  /** The user's events on each day of the month grid, while the month view is showing. */
  const [monthEvents, setMonthEvents] = useState(new Map<string, CalendarEvent[]>());
  const [loadError, setLoadError] = useState("");
  const [formState, setFormState] = useState<FormState>({ mode: "closed" });
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [account, setAccount] = useState(getSavedAccount);
  /** What the Settings tab shows: the settings, an admin page, the account details, or the suggestion form. */
  const [settingsView, setSettingsView] = useState<
    "settings" | "admin" | "adminSuggestions" | "profile" | "suggest"
  >("settings");
  /** What was made while signed out, offered to the account that just signed in. Zeros hide it. */
  const [anonymous, setAnonymous] = useState({ events: 0, todoLists: 0 });
  const [connections, setConnections] = useState<api.Connection[]>([]);
  /** Other people's events. Kept in memory only, so they stay out of syncing and off the device. */
  const [sharedEvents, setSharedEvents] = useState<api.SharedEvent[]>([]);
  const [openSharedEvent, setOpenSharedEvent] = useState<api.NamedSharedEvent | null>(null);
  const [hiddenPeople, setHiddenPeople] = useState(() =>
    account ? getHiddenPeople(account.user.id) : [],
  );

  // Other people's events must not outlive the account allowed to see them. Clearing while
  // rendering means they're never drawn for the next account.
  const accountUserId = account?.user.id;
  const [connectionsUserId, setConnectionsUserId] = useState(accountUserId);
  if (accountUserId !== connectionsUserId) {
    setConnectionsUserId(accountUserId);
    setConnections([]);
    setSharedEvents([]);
    setOpenSharedEvent(null);
    setHiddenPeople(accountUserId ? getHiddenPeople(accountUserId) : []);
  }

  const latestConnectionsFetch = useRef(0);

  /** Fetches connections and shared events. If that fails, the last result stays on screen. */
  const refreshConnections = useCallback(async () => {
    const fetchNumber = ++latestConnectionsFetch.current;
    const fetchAccount = getSavedAccount();
    if (!fetchAccount) {
      return;
    }
    try {
      const [newConnections, newSharedEvents] = await Promise.all([
        api.getConnections(fetchAccount.token),
        api.getSharedEvents(fetchAccount.token),
      ]);
      // Ignore a slow answer once a newer fetch started or the account changed.
      if (
        fetchNumber === latestConnectionsFetch.current &&
        getSavedAccount()?.token === fetchAccount.token
      ) {
        setConnections(newConnections);
        setSharedEvents(newSharedEvents);
      }
    } catch {
      // Tried again the next time the app syncs.
    }
  }, []);

  useEffect(() => {
    if (page === "people") {
      refreshConnections();
    }
  }, [page, refreshConnections]);

  const loadEvents = useCallback(async () => {
    try {
      if (view === "month") {
        setMonthEvents(await storage.getEventsForDays(monthGridDays(selectedDate)));
      } else {
        setEvents(await storage.getEventsForDay(selectedDate));
      }
      setLoadError("");
    } catch {
      setLoadError("Couldn't load your events.");
    }
    // Storage shows the signed-in user's events, so load again when that changes.
  }, [selectedDate, view, account]);

  const changeView = (newView: CalendarView) => {
    saveCalendarView(newView);
    setView(newView);
  };

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  // Syncs finish in the background, so they reload with whatever day is showing by then.
  const loadEventsRef = useRef(loadEvents);
  loadEventsRef.current = loadEvents;

  /** Syncs in the background and shows anything that came from other devices. */
  const syncInBackground = useCallback(async () => {
    refreshConnections();
    if (await sync()) {
      await loadEventsRef.current();
    }
  }, [refreshConnections]);

  // Opening the To-do tab also looks for changes made on other devices.
  useEffect(() => {
    if (page === "todos") {
      syncInBackground();
    }
  }, [page, syncInBackground]);

  // Sync on start, when the connection comes back, and when the app is brought back to the
  // front, which is when changes from other devices are most likely waiting.
  useEffect(() => {
    syncInBackground();
    const syncWhenVisible = () => {
      if (document.visibilityState === "visible") {
        syncInBackground();
      }
    };
    window.addEventListener("online", syncInBackground);
    document.addEventListener("visibilitychange", syncWhenVisible);
    return () => {
      window.removeEventListener("online", syncInBackground);
      document.removeEventListener("visibilitychange", syncWhenVisible);
    };
  }, [syncInBackground]);

  const signedIn = async (newAccount: Account) => {
    saveAccount(newAccount);
    setAccount(newAccount);
    // Sends this device's reminder choice, kept from before, to the account just signed in.
    registerPush();
    setPage("calendar");
    syncInBackground();
    setAnonymous({
      events: await storage.countAnonymousEvents(),
      todoLists: countAnonymousTodoLists(),
    });
  };

  const addAnonymous = async () => {
    setAnonymous({ events: 0, todoLists: 0 });
    if (account) {
      claimAnonymousTodoLists(account.user.id);
      await storage.claimAnonymousEvents(account.user.id);
      await loadEvents();
      syncInBackground();
    }
  };

  const signOut = async () => {
    if (!account) {
      return;
    }
    // Upload anything not yet saved, so signing out doesn't lose it.
    await sync();
    if ((await storage.getDirtyEvents(account.user.id)).length > 0) {
      setLoadError("Couldn't save your latest changes. Connect to the internet and try again.");
      return;
    }
    // While the token still works, so the server stops sending this device the account's reminders.
    await unregisterPush();
    // The session is forgotten here either way; the server dropping it too is just tidier.
    api.signOut(account.token).catch(() => {});
    clearAccount();
    clearSyncCursor(account.user.id);
    await storage.clearUserEvents(account.user.id);
    setAccount(null);
    setSettingsView("settings");
  };

  /** Keeps the account's new details, so they show everywhere and are remembered on reload. */
  const profileSaved = (user: User) => {
    if (account) {
      const updated = { ...account, user };
      saveAccount(updated);
      setAccount(updated);
    }
  };

  const setPersonShown = (userId: string, shown: boolean) => {
    if (!account) {
      return;
    }
    const others = hiddenPeople.filter((id) => id !== userId);
    const updated = shown ? others : [...others, userId];
    saveHiddenPeople(account.user.id, updated);
    setHiddenPeople(updated);
  };

  const closeForm = () => setFormState({ mode: "closed" });

  const saveEvent = async (input: EventInput, scope: RepeatScope) => {
    if (formState.mode === "edit") {
      await storage.updateEvent(formState.event, selectedDate, input, scope);
    } else {
      await storage.createEvent(input);
    }
    closeForm();
    await loadEvents();
    syncInBackground();
  };

  const deleteEvent = async (scope: RepeatScope) => {
    if (formState.mode === "edit") {
      await storage.deleteEvent(formState.event, selectedDate, scope);
    }
    closeForm();
    await loadEvents();
    syncInBackground();
  };

  const saveMove = async ({ event, input }: PendingMove, scope: RepeatScope) => {
    try {
      await storage.updateEvent(event, selectedDate, input, scope);
      // Moving part of a series creates new events, so reload to show them.
      await loadEvents();
      syncInBackground();
    } catch {
      // Put the event back where it was saved, then explain why.
      await loadEvents();
      setLoadError("Couldn't move the event.");
    }
  };

  /** Called when an event is dragged to a new start time. It keeps its length. */
  const moveEvent = (event: CalendarEvent, startMinutes: number) => {
    const duration = timeToMinutes(event.endTime) - timeToMinutes(event.startTime);
    const startTime = minutesToTime(startMinutes);
    const endTime = minutesToTime(startMinutes + duration);
    const move: PendingMove = {
      event,
      input: { ...editValues(event, selectedDate), startTime, endTime },
    };

    // Show the new time straight away so the event doesn't jump back while saving or asking.
    setEvents((current) =>
      current.map((item) => (item.id === event.id ? { ...item, startTime, endTime } : item)),
    );

    if (event.repeat === "none") {
      // A one-off event only has one day, so "this and future" is the whole event.
      saveMove(move, "this-and-future");
    } else {
      setPendingMove(move);
    }
  };

  const chooseMoveScope = (scope: RepeatScope) => {
    if (pendingMove) {
      saveMove(pendingMove, scope);
    }
    setPendingMove(null);
  };

  const cancelMove = () => {
    setPendingMove(null);
    // Put the event back at its saved time.
    loadEvents();
  };

  const migratePrompt = (anonymous.events > 0 || anonymous.todoLists > 0) && (
    <MigratePrompt
      eventCount={anonymous.events}
      todoListCount={anonymous.todoLists}
      onAdd={addAnonymous}
      onNotNow={() => setAnonymous({ events: 0, todoLists: 0 })}
    />
  );

  const bottomNav = (
    <BottomNav
      currentPage={page}
      onSelectPage={setPage}
      pendingCount={
        connections.filter((c) => c.status === "pending" && c.direction === "incoming").length
      }
    />
  );

  if (page === "home") {
    return (
      <div className="app">
        <HomePage account={account} onSignedIn={signedIn} />
        {bottomNav}
        {migratePrompt}
      </div>
    );
  }

  if (page === "people") {
    return (
      <div className="app">
        <PeoplePage
          account={account}
          connections={connections}
          hiddenPeople={hiddenPeople}
          onGoToSignIn={() => setPage("home")}
          onChanged={refreshConnections}
          onSetShown={setPersonShown}
        />
        {bottomNav}
      </div>
    );
  }

  if (page === "todos") {
    return (
      <div className="app">
        {/* Keyed so one user's lists are never carried over and saved as another's. */}
        <TodoPage key={account?.user.id ?? ""} userId={account?.user.id} onChanged={syncInBackground} />
        {bottomNav}
      </div>
    );
  }

  if (page === "settings") {
    return (
      <div className="app">
        {loadError && <div className="error-banner">{loadError}</div>}
        {settingsView === "admin" && account?.user.role === "admin" ? (
          <AdminPage account={account} onBack={() => setSettingsView("settings")} />
        ) : settingsView === "adminSuggestions" && account?.user.role === "admin" ? (
          <AdminSuggestionsPage account={account} onBack={() => setSettingsView("settings")} />
        ) : settingsView === "suggest" && account ? (
          <SuggestFeaturePage account={account} onBack={() => setSettingsView("settings")} />
        ) : settingsView === "profile" && account ? (
          <ProfilePage
            account={account}
            onSaved={profileSaved}
            onBack={() => setSettingsView("settings")}
          />
        ) : (
          <SettingsPage
            account={account}
            onGoToSignIn={() => setPage("home")}
            onSignOut={signOut}
            onOpenAdmin={() => setSettingsView("admin")}
            onOpenProfile={() => setSettingsView("profile")}
            onOpenSuggest={() => setSettingsView("suggest")}
            onOpenAdminSuggestions={() => setSettingsView("adminSuggestions")}
          />
        )}
        {bottomNav}
      </div>
    );
  }

  // Only people still connected, so a removed person's events go as soon as the list updates.
  const ownerNames = new Map(
    connections.filter((c) => c.status === "accepted").map((c) => [c.user.id, c.user.name]),
  );
  /** Other people's events on `dateKey`, leaving out anyone the user chose to hide. */
  const sharedEventsOn = (dateKey: string): api.NamedSharedEvent[] =>
    sharedEvents.flatMap((event) => {
      const ownerName = ownerNames.get(event.ownerUserId);
      return ownerName !== undefined &&
        !hiddenPeople.includes(event.ownerUserId) &&
        storage.occursOn(event, dateKey)
        ? [{ ...event, ownerName }]
        : [];
    });

  return (
    <div className="app">
      <Header
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        view={view}
        onViewChange={changeView}
      />
      {view === "day" && <DateStrip selectedDate={selectedDate} onSelectDate={setSelectedDate} />}

      {loadError && <div className="error-banner">{loadError}</div>}

      <main className="main">
        {view === "month" ? (
          <MonthView
            date={selectedDate}
            eventsByDay={monthEvents}
            sharedEventsByDay={
              new Map(monthGridDays(selectedDate).map((day) => [day, sharedEventsOn(day)]))
            }
            onSelectDay={(day) => {
              setSelectedDate(day);
              changeView("day");
            }}
            onNextMonth={() => setSelectedDate(addMonths(selectedDate, 1))}
            onPreviousMonth={() => setSelectedDate(addMonths(selectedDate, -1))}
          />
        ) : (
          <DayView
            date={selectedDate}
            events={events}
            sharedEvents={sharedEventsOn(selectedDate)}
            onEventClick={(event) => setFormState({ mode: "edit", event })}
            onSharedEventClick={setOpenSharedEvent}
            onEventMove={moveEvent}
            onEmptySlotClick={(hour) => setFormState({ mode: "create", startHour: hour })}
            onNextDay={() => setSelectedDate(addDays(selectedDate, 1))}
            onPreviousDay={() => setSelectedDate(addDays(selectedDate, -1))}
          />
        )}
        <button
          className="fab"
          onClick={() => setFormState({ mode: "create" })}
          aria-label="Add event"
        >
          <PlusIcon size={32} />
        </button>
      </main>

      {bottomNav}

      {openSharedEvent && (
        <SharedEventSheet
          event={openSharedEvent}
          date={selectedDate}
          onClose={() => setOpenSharedEvent(null)}
        />
      )}

      {formState.mode !== "closed" && (
        <EventForm
          event={formState.mode === "edit" ? formState.event : null}
          initialValues={
            formState.mode === "edit"
              ? editValues(formState.event, selectedDate)
              : newEventDefaults(selectedDate, formState.startHour)
          }
          onSave={saveEvent}
          onDelete={deleteEvent}
          onClose={closeForm}
        />
      )}

      {pendingMove && (
        <RepeatChoiceSheet
          title="Move repeating event"
          onChoose={chooseMoveScope}
          onCancel={cancelMove}
        />
      )}

      {migratePrompt}
    </div>
  );
}
