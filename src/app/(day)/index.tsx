import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { RefreshControl } from 'react-native';

import { TripCard } from '@/components/day/trip-card';
import { DayPicker } from '@/components/day-picker';
import { DayTimeline } from '@/components/day-timeline';
import { ExamDayCard } from '@/components/exam-day-card';
import { GoSomewhereCard } from '@/components/go-somewhere-card';
import { MovedSessionsNote } from '@/components/moved-sessions-note';
import { Screen } from '@/components/screen';
import { SetupChecklist } from '@/components/setup-checklist';
import { LoadingCard, MessageCard } from '@/components/status-card';
import { useTripTarget } from '@/hooks/use-commute-plan';
import { examForCard, type ExamDay } from '@/lib/exam-day';
import { formatLongDate, formatShortDate, relativeDayName } from '@/lib/format';
import { type SavedPlace, tripMeetings } from '@/lib/places';
import {
  chooseTrip,
  classDayOn,
  type ClassMeeting,
  type DatedEvent,
  type PlannerSettings,
  startOfDay,
  type UpcomingTrip,
} from '@/lib/schedule';
import { dateFromKey, dayOffOn, type Semester } from '@/lib/semester';
import { examEvents } from '@/lib/todos';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

/** How often the screen's clock ticks, for the countdown and rolling over to the next day. */
const CLOCK_TICK_MS = 15_000;

/** The current time, updated every 15 seconds so the countdown and "today" stay current. */
function useCurrentTime(): [Date, () => void] {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return [now, () => setNow(new Date())];
}

export default function DayScreen() {
  const { state, reload } = usePlanner();
  const { state: todoState } = useTodos();
  const [now, refreshNow] = useCurrentTime();

  if (state.status === 'loading') {
    return (
      <Screen title="Your day" nativeTitle>
        <LoadingCard label="Loading your schedule…" />
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen title="Your day" nativeTitle>
        <MessageCard
          tone="error"
          icon="exclamationmark.triangle"
          title="Something went wrong"
          message={state.message}
          actionLabel="Try again"
          onAction={reload}
        />
      </Screen>
    );
  }

  // Exams in the to-do list get a planned trip on their day, just like classes.
  const exams = todoState.status === 'ready' ? examEvents(todoState.todos) : [];

  // Regular visits to saved places are planned like classes.
  const schedule = tripMeetings(state.classes, state.places);
  if (schedule.length === 0 && exams.length === 0) {
    return (
      <Screen title="Your day" nativeTitle>
        <SetupChecklist />
        <MessageCard
          icon="calendar.badge.plus"
          title="No classes yet"
          message="Add your classes to plan your mornings."
          details="Once your weekly classes are in, this screen tells you when to wake up and when to leave, walking or by bus."
          actionLabel="Add classes"
          onAction={() => router.navigate('/classes')}
        />
      </Screen>
    );
  }

  // From the evening before a final until it ends, Day leads with the exam-day card.
  const examDay = todoState.status === 'ready' ? examForCard(todoState.todos, now) : null;

  return (
    <DayContent
      examDay={examDay}
      classes={schedule}
      exams={exams}
      places={state.places}
      settings={state.settings}
      semester={state.semester}
      now={now}
      refreshNow={refreshNow}
    />
  );
}

function DayContent({
  examDay,
  classes,
  exams,
  places,
  semester,
  settings,
  now,
  refreshNow,
}: {
  examDay: ExamDay | null;
  classes: ClassMeeting[];
  exams: DatedEvent[];
  semester: Semester;
  places: SavedPlace[];
  settings: PlannerSettings;
  now: Date;
  refreshNow: () => void;
}) {
  // Null means "follow the day as it goes", which is where the screen opens.
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const pickedDay = selectedDay === null ? null : classDayOn(selectedDay, classes, exams, semester);
  // A picked day always shows its morning plan; otherwise the day decides.
  const followingTrip = chooseTrip(classes, now, exams, semester);
  let trip: UpcomingTrip = followingTrip;
  if (pickedDay !== null) {
    trip =
      pickedDay.classes.length > 0
        ? { kind: 'morning', classDay: pickedDay, doneForToday: false }
        : { kind: 'none' };
  }
  const shownDay =
    trip.kind === 'none' ? (pickedDay ?? classDayOn(now, classes, exams, semester)) : trip.classDay;
  const { target, position } = useTripTarget(trip, settings);
  const dayOff = dayOffOn(now, semester);
  // The exam-day card is about today, so it hides while you look at another day.
  const examCard = selectedDay === null ? examDay : null;
  const needsHome = target === null || !target.fromCurrentLocation;

  let main: ReactNode;
  let showsTrip = false;
  if (target === null) {
    main = (
      <MessageCard
        icon="sun.max"
        title="No classes"
        message={`Nothing to get to on ${formatLongDate(shownDay.date)}.`}
        details="Pick another day above to see its plan."
      />
    );
  } else if (needsHome && settings.homeAddress.trim() === '') {
    main = (
      <MessageCard
        icon="house"
        title="Where do you leave from?"
        message="Add your home address in Settings."
        details="Trips to class are planned from your home address."
        actionLabel="Open Settings"
        onAction={() => router.navigate('/settings')}
      />
    );
  } else if (needsHome && settings.homePlace === null) {
    main = (
      <MessageCard
        icon="house"
        title="Confirm your home address"
        message="Open Settings and tap Save."
        details="Google shows the address it found, so you can check your home is in the right place before trips are planned from it."
        actionLabel="Open Settings"
        onAction={() => router.navigate('/settings')}
      />
    );
  } else if (target.meeting.building.trim() === '') {
    main = (
      <MessageCard
        tone="error"
        icon="mappin.slash"
        title={`${target.meeting.name} has no location`}
        message="Add its building on the Classes tab."
        details="Without a building, the app can't plan your walk or bus. If it isn't really a class, remove it instead."
        actionLabel="Open Classes"
        onAction={() => router.navigate('/classes')}
      />
    );
  } else {
    showsTrip = true;
    main = (
      <TripCard
        variant={trip.kind === 'next-class' ? 'next-class' : 'morning'}
        target={target}
        classDay={shownDay}
        settings={settings}
        positionStatus={position.status}
        now={now}
        aboveTrip={
          examCard === null
            ? undefined
            : (times) => (
                <ExamDayCard
                  examDay={examCard}
                  // "Leave by" only when the trip below is to this exam.
                  leaveAt={times?.className === examCard.todo.title ? times.leaveAt : null}
                  now={now}
                />
              )
        }
      />
    );
  }

  return (
    <Screen
      nativeTitle
      title={relativeDayName(shownDay.date, now)}
      subtitle={formatLongDate(shownDay.date)}
      refreshControl={<RefreshControl refreshing={false} onRefresh={refreshNow} />}>
      <SetupChecklist />
      <DayPicker
        now={now}
        selected={shownDay.date}
        busyDays={(day) => classDayOn(day, classes, exams, semester).classes.length > 0}
        onSelect={(day) => {
          // Picking the day the screen is already following goes back to following it, so
          // "Today" shows the next class (not this morning) once the day has started.
          const followed = followingTrip.kind === 'none' ? null : followingTrip.classDay.date;
          const isFollowedDay =
            followed !== null && startOfDay(day).getTime() === followed.getTime();
          setSelectedDay(isFollowedDay ? null : day);
        }}
      />
      <MovedSessionsNote />
      {dayOff !== null && selectedDay === null && (
        <MessageCard
          icon="sun.max"
          title={`No classes · ${dayOff.name}`}
          message={`Until ${formatShortDate(dateFromKey(dayOff.end))}. Here's your plan for the next class day.`}
        />
      )}
      {trip.kind === 'morning' && trip.doneForToday && dayOff === null && (
        <MessageCard
          icon="checkmark.circle"
          title="Done for today"
          message={`Here's your plan for ${relativeDayName(shownDay.date, now).toLowerCase()}.`}
          details="That was your last class today."
        />
      )}
      {!showsTrip && examCard !== null && (
        <ExamDayCard examDay={examCard} leaveAt={null} now={now} />
      )}
      {main}
      {/* With a trip, the timeline sits under the trip card, which knows the leave time. */}
      {!showsTrip && <DayTimeline classDay={shownDay} trip={null} now={now} />}
      <GoSomewhereCard places={places} settings={settings} now={now} />
    </Screen>
  );
}
