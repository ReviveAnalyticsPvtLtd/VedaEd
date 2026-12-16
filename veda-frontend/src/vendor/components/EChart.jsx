import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";

export default function EChart({ option, style, className }) {
  const containerRef = useRef(null);
  const chartRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const chart = echarts.init(el);
    chartRef.current = chart;

    const handleResize = () => chart.resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(handleResize) : null;
    if (ro) ro.observe(el);
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      if (ro) ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current || !option) return;
    chartRef.current.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option]);

  return <div ref={containerRef} className={className} style={{ width: "100%", height: "100%", ...style }} />;
}
