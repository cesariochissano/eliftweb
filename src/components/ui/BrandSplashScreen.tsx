import { motion } from 'framer-motion';
import { Logo } from './logo';

/** Full-viewport pure black splash screen featuring the centered official eLift logo. */
export default function BrandSplashScreen() {
    return (
        <motion.div
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: 'easeOut' }}
            className="fixed inset-0 z-[10000] bg-black flex items-center justify-center px-8 select-none pointer-events-none"
            aria-label="A iniciar eLift"
            role="status"
        >
            <motion.div
                initial={{ opacity: 0.9, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="flex items-center justify-center"
            >
                <Logo variant="dark" className="w-44 sm:w-52 h-auto" />
            </motion.div>
        </motion.div>
    );
}
