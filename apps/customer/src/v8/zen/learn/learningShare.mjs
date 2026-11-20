// Explicit, private file sharing. No public verification URL or server publication.
export function downloadLearningFile(file) {
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href; link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1500);
}

export async function shareLearningFile(file, title) {
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title, files: [file] });
    return 'Shared the copy you selected.';
  }
  downloadLearningFile(file);
  return 'Downloaded your private copy. Choose where to share it.';
}

export function passportFile(user, view) {
  const name = user.display_name || user.name || (user.public_username ? `@${user.public_username}` : 'HOWDI learner');
  const lines = ['HOWDI Skill Passport — private copy', name,
    ...(user.public_username ? [`@${user.public_username}`] : []), '', 'Skills earned'];
  if (!view.skills.length) lines.push('No valid certificates yet.');
  for (const item of view.skills) lines.push(`${item.course} · Certificate ${item.number}`);
  lines.push('', 'Learning in progress');
  for (const course of view.inProgress) lines.push(`${course.title} · ${Math.max(0, Math.min(100, Number(course.progress) || 0))}%`);
  if (!view.inProgress.length) lines.push('No courses in progress.');
  lines.push('', 'This copy reflects the owner’s records when exported. It is not public verification or a new credential. Revoked certificates are excluded.');
  return new File([lines.join('\n')], 'howdi-skill-passport.txt', { type: 'text/plain;charset=utf-8' });
}

export function certificateFile(certificate, issuedDate) {
  const who = certificate.learner?.display_name || (certificate.learner?.public_username ? `@${certificate.learner.public_username}` : 'HOWDI learner');
  const text = ['HOWDI Learn & Earn — certificate copy', certificate.course,
    `Awarded to ${who}`, `Certificate ${certificate.number}`, `Issued ${issuedDate}`,
    '', 'Exported from the owner’s valid certificate record. Public verification is not available; this file does not create a public record.'].join('\n');
  return new File([text], `howdi-certificate-${certificate.number}.txt`, { type: 'text/plain;charset=utf-8' });
}
