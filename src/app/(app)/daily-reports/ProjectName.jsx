// A project's name on the Daily reports page (CONTRACT 30): its ProjectLabel, or for an entry on a
// project request "Name (requested)" on a plain grey label (no colour, no link). Server-safe.
import ProjectLabel from '@/components/ProjectLabel';
import styles from './ProjectName.module.css';

/**
 * @param {{ project: { name: string, color: string | null, requested?: boolean },
 *   size?: 'sm' | 'md', className?: string }} props
 */
export default function ProjectName({ project, size = 'sm', className }) {
  if (!project.requested) {
    return <ProjectLabel project={project} size={size} className={className} />;
  }
  return (
    <ProjectLabel
      project={{ name: project.name, color: null }}
      size={size}
      className={[styles.requested, className].filter(Boolean).join(' ')}
    >
      {`${project.name} (requested)`}
    </ProjectLabel>
  );
}
