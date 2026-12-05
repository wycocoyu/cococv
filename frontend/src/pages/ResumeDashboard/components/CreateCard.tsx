import React from 'react'
import { motion } from 'framer-motion'
import { Card, CardContent, CardTitle, CardDescription } from './ui/card'
import { Plus } from './Icons'
import { cn } from '@/lib/utils'
import { useLocale } from '@/contexts/LocaleContext'

interface CreateCardProps {
  onClick: () => void
}

export const CreateCard: React.FC<CreateCardProps> = ({ onClick }) => {
  const { t } = useLocale()
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2, transition: { duration: 0.15 } }}
      onClick={onClick}
      className="relative group"
    >
      <Card
        className={cn(
          "resume-dashboard-card relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-dashed border-paper-300 transition-[border-color,box-shadow,background-color] duration-150",
          "bg-paper-50/60 hover:border-ink-300 hover:bg-paper-50 hover:shadow-elev-md",
          "neo:rounded-none neo:border-2 neo:border-dashed neo:border-black neo:bg-[#F2F1EA] neo:hover:bg-[#E5E5E0] neo:hover:shadow-none"
        )}
      >
        <CardContent className="z-10 flex h-full flex-1 flex-col items-center justify-center pt-6 text-center">
          <motion.div
            className="mb-4 rounded-xl bg-brand p-3 text-white shadow-sm neo:rounded-none neo:border-2 neo:border-black neo:bg-[#4285F4] neo:text-white neo:shadow-[2px_2px_0px_0px_#000000]"
          >
            <Plus className="h-6 w-6" />
          </motion.div>

          <CardTitle className="font-sans text-lg font-semibold tracking-tight text-ink neo:text-black">
            {t('dash.create')}
          </CardTitle>

          <CardDescription className="mt-2 max-w-[180px] text-sm text-ink-500 neo:font-mono neo:text-black/50">
            {t('dash.createDesc')}
          </CardDescription>
        </CardContent>
      </Card>
    </motion.div>
  )
}

