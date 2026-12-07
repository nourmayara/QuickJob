type Attendance = {
  status: string;
  startAt: Date;
  endAt: Date;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  payment: unknown;
};
import { attendanceWindows } from "./schedule-time";

export function attendanceAvailability(engagement: Attendance, now = new Date()) {
  const windows = attendanceWindows(engagement.startAt, engagement.endAt);
  const checkInBase = !engagement.checkedInAt && !engagement.checkedOutAt && !engagement.payment && engagement.status === "CONFIRMED";
  const checkOutBase = engagement.status === "IN_PROGRESS" && !!engagement.checkedInAt && !engagement.checkedOutAt;
  const canCheckInNow = checkInBase && now >= windows.checkInOpensAt && now <= windows.checkInClosesAt;
  const canCheckOutNow = checkOutBase && now >= windows.checkOutOpensAt && now <= windows.checkOutClosesAt;
  const checkInReason = !checkInBase ? "Le Check-in a déjà été effectué ou l’engagement n’est pas confirmé."
    : now < windows.checkInOpensAt ? "Le Check-in n’est pas encore ouvert."
    : now > windows.checkInClosesAt ? "La fenêtre de Check-in est dépassée." : null;
  const checkOutReason = !checkOutBase ? "Le Check-out nécessite un Check-in valide et ne peut être effectué qu’une fois."
    : now < windows.checkOutOpensAt ? "Le Check-out sera disponible à l’heure de fin."
    : now > windows.checkOutClosesAt ? "La fenêtre de Check-out est dépassée. Ouvrez un litige pour un traitement sécurisé." : null;
  return { ...windows, canCheckIn: canCheckInNow, canCheckOut: canCheckOutNow, checkInReason, checkOutReason };
}

export function canCheckIn(engagement: Attendance, now = new Date()) {
  return attendanceAvailability(engagement, now).canCheckIn;
}

export function canCheckOut(engagement: Omit<Attendance, "payment">, now = new Date()) {
  return attendanceAvailability({ ...engagement, payment: null }, now).canCheckOut;
}
export function canReportCheckOutProblem(engagement: Omit<Attendance, "payment">, now = new Date()) {
  return engagement.status === "IN_PROGRESS" && !!engagement.checkedInAt && !engagement.checkedOutAt &&
    now > attendanceWindows(engagement.startAt, engagement.endAt).checkOutClosesAt;
}

export function hasValidatedCheckOut(engagement: Pick<Attendance, "checkedInAt" | "checkedOutAt"> & {
  completedAt: Date | null;
  validatedAt: Date | null;
}) {
  const departure = engagement.checkedOutAt?.getTime();
  return !!engagement.checkedInAt && departure !== undefined && departure >= engagement.checkedInAt.getTime() &&
    departure === engagement.completedAt?.getTime() && departure === engagement.validatedAt?.getTime();
}
