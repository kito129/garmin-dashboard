import * as echarts from "echarts/core";
import type { EChartsInstance } from "./echart";

// Charts in this group follow each other's zoom (they share a dataZoom id). Only charts on the distance axis join it.
const ACTIVITY_GROUP = "activity-distance";

// Join the zoom group, or leave it. A chart that leaves keeps its own window and stops following.
export function linkZoom(chart: EChartsInstance, linked: boolean) {
  if (chart.isDisposed()) return;
  chart.group = linked ? ACTIVITY_GROUP : "";
  if (linked) echarts.connect(ACTIVITY_GROUP);
}
