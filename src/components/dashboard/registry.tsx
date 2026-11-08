import type { ComponentType } from "react";
import type { WidgetType } from "@/lib/dashboard-layout";
import {
  BestsWidget,
  CalendarWidget,
  FitnessWidget,
  HrvWidget,
  RecentWidget,
  RestingHrWidget,
  SleepWidget,
  TodayWidget,
  VolumeWidget,
  WeekWidget,
  type WidgetProps,
} from "./widgets";
import { NextWorkoutWidget, PlanWeekWidget } from "./plan-widgets";

export type WidgetDefinition = {
  title: string;
  description: string;
  href?: string;
  component: ComponentType<WidgetProps>;
};

export const WIDGETS: Record<WidgetType, WidgetDefinition> = {
  today: {
    title: "Today",
    description: "Latest resting HR, HRV, sleep, Body Battery, stress and steps",
    href: "/health",
    component: TodayWidget,
  },
  week: {
    title: "This week",
    description: "Sessions, time, distance and load vs last week",
    href: "/trends",
    component: WeekWidget,
  },
  recent: {
    title: "Recent activities",
    description: "Your latest sessions",
    href: "/activities",
    component: RecentWidget,
  },
  bests: {
    title: "Running bests",
    description: "Fastest 1 km, 5 km, 10 km and half marathon",
    href: "/trends",
    component: BestsWidget,
  },
  volume: {
    title: "Weekly volume",
    description: "Hours per week by sport, last 12 weeks",
    href: "/trends",
    component: VolumeWidget,
  },
  fitness: {
    title: "Fitness & fatigue",
    description: "42-day and 7-day training load, last 90 days",
    href: "/trends",
    component: FitnessWidget,
  },
  hrv: {
    title: "HRV",
    description: "Nightly HRV against your balanced range, 30 days",
    href: "/health",
    component: HrvWidget,
  },
  sleep: { title: "Sleep", description: "Sleep stages, last 14 nights", href: "/health", component: SleepWidget },
  calendar: {
    title: "Training calendar",
    description: "Daily training load, last 6 months",
    href: "/trends",
    component: CalendarWidget,
  },
  restingHr: { title: "Resting heart rate", description: "Last 90 days", href: "/health", component: RestingHrWidget },
  nextWorkout: {
    title: "Next workout",
    description: "The next sessions of your active plan",
    href: "/plan",
    component: NextWorkoutWidget,
  },
  planWeek: {
    title: "This week's plan",
    description: "Planned vs done, key sessions and load this week",
    href: "/plan",
    component: PlanWeekWidget,
  },
};
