import { messages, type Locale } from '../i18n'

const profile = 'https://github.com/52JDK'
export const repository = `${profile}/stock-planet`

export function ProjectLinks({ locale }: { locale: Locale }) {
  const t = messages[locale]
  return (
    <div className="project-links hud-glass pointer-events-auto flex items-center rounded-full">
      <a
        href={profile}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t.profileLink}
        title="@52JDK"
      >
        <img
          src={`${import.meta.env.BASE_URL}52jdk.jpg`}
          alt=""
          width="22"
          height="22"
          className="rounded-full"
        />
        <span className="hidden lg:inline">@52JDK</span>
      </a>
      <a
        href={repository}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t.repoLink}
        title={repository}
      >
        GitHub{' '}
        <span aria-hidden="true" className="text-sky-300">
          ↗
        </span>
      </a>
    </div>
  )
}
