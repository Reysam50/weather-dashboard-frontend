"use client";

import { BarChart, LineChart, ScatterChart } from "echarts/charts";
import {
  DataZoomComponent, GraphicComponent, GridComponent, MarkAreaComponent,
  MarkLineComponent, PolarComponent, TooltipComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import type { EChartsCoreOption } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";

echarts.use([
  BarChart, LineChart, ScatterChart, DataZoomComponent, GraphicComponent, GridComponent,
  MarkAreaComponent, MarkLineComponent, PolarComponent, TooltipComponent, CanvasRenderer,
]);

interface EChartProps {
  option: EChartsCoreOption;
  height?: number;
  label: string;
  /** Keep the reader's zoom when new data replaces the option. */
  keepZoom?: boolean;
}

export default function EChart({ option, height = 280, label, keepZoom = false }: EChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof echarts.init> | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const instance = echarts.init(box.current);
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(box.current);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    // Replace, so removed series don't linger.
    const instance = chart.current;
    if (!instance) return;
    const current = keepZoom ? (instance.getOption() as { dataZoom?: { start?: number; end?: number }[] } | undefined) : undefined;
    const zoom = current?.dataZoom?.[0];
    instance.setOption(option, true);
    if (zoom) instance.dispatchAction({ type: "dataZoom", start: zoom.start, end: zoom.end });
  }, [option, keepZoom]);

  return <div ref={box} role="img" aria-label={label} style={{ height, width: "100%" }} />;
}
