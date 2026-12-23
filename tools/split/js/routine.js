// Split — routine rotation: which workout comes next (SPEC §3 Train).
// Pure: no DOM, storage, clock or randomness.
//
// `sessions` is a flat list of sessions (from every loaded month doc). Only
// finished sessions count; the session in progress is ignored.

// The finished sessions of one routine, newest first (by finish time).
export function finishedSessionsOf(routineId, sessions) {
  return sessions
    .filter((s) => s.routineId === routineId && s.finishedAt)
    .sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt));
}

// The routine's workouts in rotation order: the next one first, then the
// rest in routine order after it, wrapping round.
//
// The next one is the routine's chosen next workout (SPEC §9 nextOverride,
// set by Skip / Make next) while that choice is newer than the routine's
// last finished session and its workout still exists. Otherwise it's the
// one after the last one finished (the first if none has been finished),
// so the one just done comes last. A session whose workout has since been
// deleted from the routine is passed over, and the newest one whose
// workout still exists decides.
// `finished` is finishedSessionsOf() for this routine.
function rotation(routine, finished) {
  const { workouts } = routine;
  const from = (i) => [...workouts.slice(i), ...workouts.slice(0, i)];
  const chosen = chosenIndex(routine, finished[0]);
  if (chosen !== -1) return from(chosen);
  for (const session of finished) {
    const i = workouts.findIndex((w) => w.id === session.workoutId);
    if (i !== -1) return from((i + 1) % workouts.length);
  }
  return [...workouts];
}

// Where the chosen next workout is in the routine, or -1 when there's no
// choice, it's no newer than `last` (the routine's newest finished session)
// or its workout is gone.
function chosenIndex(routine, last) {
  const choice = routine.nextOverride;
  if (!choice) return -1;
  if (last && !(Date.parse(choice.at) > Date.parse(last.finishedAt))) return -1;
  return routine.workouts.findIndex((w) => w.id === choice.workoutId);
}

// The next workout in a routine (the first of its rotation), or null for a
// routine with no workouts.
export function nextWorkout(routine, sessions) {
  return rotation(routine, finishedSessionsOf(routine.id, sessions))[0] ?? null;
}

// Start a workout (SPEC §3 Train [15]): every workout that can be started,
// grouped by routine. The Solo workouts container (solo: true) comes first,
// then every other routine in Plan order, active or not. Routines with no
// workouts are left out.
//   [{ routine, workouts: [{ workout, last }] }]
// Workouts keep the routine's own order (this is a picker, not the
// rotation); last is the workout's newest finished session in this
// routine, or null if never done.
export function startableWorkouts(routines, sessions) {
  const ordered = [...routines.filter((r) => r.solo), ...routines.filter((r) => !r.solo)];
  return ordered.filter((r) => r.workouts.length > 0).map((routine) => {
    const finished = finishedSessionsOf(routine.id, sessions);
    return {
      routine,
      workouts: routine.workouts.map((workout) => ({
        workout,
        last: finished.find((s) => s.workoutId === workout.id) ?? null,
      })),
    };
  });
}

// Train's rows (SPEC §3 Train): one per active routine, in Plan order.
// Solo workouts never get a row (SPEC §3 Plan, phase 15).
//   routine:  the routine
//   workouts: [{ workout, last }] in rotation order, next first (empty for
//             a routine with no workouts); last is this workout's newest
//             finished session in this routine, or null if never done
export function todayRows(routines, sessions) {
  return routines.filter((r) => r.active && !r.solo).map((routine) => {
    const finished = finishedSessionsOf(routine.id, sessions);
    return {
      routine,
      workouts: rotation(routine, finished).map((workout) => ({
        workout,
        last: finished.find((s) => s.workoutId === workout.id) ?? null,
      })),
    };
  });
}
