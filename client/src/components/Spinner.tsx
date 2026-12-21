import { motion } from "motion/react";

export function Spinner({ size }: { size: number }) {
  return (
    <div className="flex justify-center items-center rounded-lg">
      <motion.div
        style={{ width: size, height: size }}
        className="rounded-[50%] border-2 border-black border-t-white will-change-transform"
        animate={{ transform: "rotate(360deg)" }}
        transition={{
          duration: 0.75,
          repeat: Infinity,
          ease: "linear",
        }}
      />
    </div>
  );
}
