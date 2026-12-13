import type { ReactNode } from 'react'

export interface HeaderProps {
  back?: ReactNode
  title?: ReactNode
  /** Scoreboard slot: the header's right side is the only place the score lives. */
  score?: ReactNode
}

export function Header({ back, title, score }: HeaderProps) {
  return (
    <header className="header" data-testid="table-header">
      <div className="header__slot">{back}</div>
      <div className="header__title">{title}</div>
      <div className="header__slot header__slot--end">{score}</div>
    </header>
  )
}
