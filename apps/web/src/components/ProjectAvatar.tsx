const COLORS = ['#2457c5', '#7b4fcb', '#2b9a59', '#d4443b', '#d38b14', '#3399c2', '#c2477f', '#4f6b8f'];

export function ProjectAvatar({ projectKey, size = 24 }: { projectKey: string; size?: number }) {
  let h = 0;
  for (const c of projectKey) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(4, size / 5),
        background: COLORS[h % COLORS.length],
        color: '#fff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize: Math.round(size * 0.42),
        flexShrink: 0,
      }}
      aria-hidden
    >
      {projectKey.slice(0, 2)}
    </span>
  );
}
