// Chart options for a touch screen. They are opt-in: a mouse needs the opposite, a tooltip that goes away when the
// pointer leaves the chart.
export function touchOptions() {
  return {
    dataZoomInside: {
      // A swipe that starts on the chart must still scroll the page.
      preventDefaultMouseMove: false,
      // One finger moves the crosshair; only a pinch moves the zoom window. Panning a zoomed chart is for the slider.
      moveOnMouseMove: false,
    },
    tooltip: {
      confine: true,
      // Lifting the finger ends the touch like a mouse-out. Keep the tooltip until the user taps outside the chart.
      alwaysShowContent: true,
    },
  };
}
