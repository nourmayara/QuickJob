import assert from "node:assert/strict";
import { attendanceWindows, isFutureMissionInput, localParts, missionInputInterval, scheduleInstant } from "../src/lib/schedule-time.ts";

const startAt = scheduleInstant("2036-01-15", "09:00");
const endAt = scheduleInstant("2036-01-15", "17:00");
assert.equal(startAt.toISOString(), "2036-01-15T08:00:00.000Z");
assert.equal(localParts(startAt).date, "2036-01-15");
assert.equal(localParts(startAt).time, "09:00");
assert.equal(missionInputInterval("2036-01-15", "17:00", "09:00"), null);
assert.equal(missionInputInterval("2036-01-15", "23:00", "00:30"), null);
assert.equal(isFutureMissionInput("2036-01-15", "09:00", "17:00", new Date("2036-01-15T07:59:59Z")), true);
assert.equal(isFutureMissionInput("2036-01-15", "09:00", "17:00", startAt), false);

const windows = attendanceWindows(startAt, endAt);
assert.equal(windows.checkInOpensAt.toISOString(), "2036-01-15T07:45:00.000Z");
assert.equal(windows.checkInClosesAt.toISOString(), "2036-01-15T08:30:00.000Z");
assert.equal(windows.checkOutOpensAt.toISOString(), "2036-01-15T16:00:00.000Z");
assert.equal(windows.checkOutClosesAt.toISOString(), "2036-01-15T17:00:00.000Z");
assert.ok(new Date(windows.checkInOpensAt.getTime() - 1) < windows.checkInOpensAt);
assert.ok(windows.checkInOpensAt <= startAt && startAt <= windows.checkInClosesAt);
assert.ok(new Date(windows.checkInClosesAt.getTime() + 1) > windows.checkInClosesAt);
assert.ok(new Date(endAt.getTime() - 1) < windows.checkOutOpensAt);
assert.ok(windows.checkOutOpensAt <= endAt && endAt <= windows.checkOutClosesAt);
assert.ok(new Date(windows.checkOutClosesAt.getTime() + 1) > windows.checkOutClosesAt);
console.log("Règles temporelles: conversion Tunis, mission future et limites exactes Check-in/Check-out validées.");
