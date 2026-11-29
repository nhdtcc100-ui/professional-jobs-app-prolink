import React from 'react';
import { motion } from 'motion/react';

interface RecedeCardProps {
  children: React.ReactNode;
  className?: string;
}

export const RecedeCard: React.FC<RecedeCardProps> = ({ children, className = '' }) => {
  return (
    <motion.div
      initial={{ opacity: 0.65 }}
      whileInView={{ opacity: 1 }}
      exit={{ opacity: 0.6 }}
      viewport={{ margin: "-25px 0px -25px 0px", amount: 0.12 }}
      transition={{
        duration: 0.2,
        ease: [0.22, 1, 0.36, 1]
      }}
      className={`transform-gpu ${className}`}
    >
      {children}
    </motion.div>
  );
};
