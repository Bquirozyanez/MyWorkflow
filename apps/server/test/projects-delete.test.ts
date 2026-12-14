import { describe, expect, it } from 'vitest';
import { addComment, addLink, createIssue, getIssueDetail } from '../src/modules/issues/service';
import { deleteProject, listProjects, updateProject } from '../src/modules/projects/service';
import { searchIssues } from '../src/modules/search/service';
import { createSprint } from '../src/modules/sprints/service';
import { createVersion } from '../src/modules/versions/service';
import { makeCtx, makeProject } from './helpers';

describe('eliminar proyecto', () => {
  it('exige repetir la clave', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    expect(() => deleteProject(ctx, 'WEB', undefined)).toThrow(/escribe su clave/);
    expect(() => deleteProject(ctx, 'WEB', 'OTRA')).toThrow(/escribe su clave/);
    expect(listProjects(ctx.db)).toHaveLength(1);
  });

  it('borra el proyecto y todo lo suyo sin tocar otros proyectos', () => {
    const ctx = makeCtx();
    const { project } = makeProject(ctx);
    makeProject(ctx, 'APP');
    const s = createSprint(ctx, project.id, {});
    const v = createVersion(ctx, project.id, { name: 'v1' });
    const epic = createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'E' });
    const story = createIssue(ctx, { projectKey: 'WEB', type: 'story', title: 'S', parentId: epic.id, sprintId: s.id, fixVersionId: v.id, labels: ['ui'] });
    createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'Sub', parentId: story.id });
    addComment(ctx, story.key, { bodyHtml: '<p>hola</p>' });
    const other = createIssue(ctx, { projectKey: 'APP', type: 'task', title: 'Otra' });
    addLink(ctx, other.key, { targetKey: story.key, type: 'blocks' });
    updateProject(ctx, 'WEB', { key: 'NUEVA' }); // deja un alias de clave

    deleteProject(ctx, 'NUEVA', 'nueva');

    expect(listProjects(ctx.db, { includeArchived: true }).map((p) => p.key)).toEqual(['APP']);
    for (const table of ['issues WHERE project_id = 1', 'sprints', 'versions', 'statuses WHERE project_id = 1', 'comments', 'issue_links', 'project_key_aliases']) {
      expect(ctx.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get(), table).toBe(0);
    }
    expect(getIssueDetail(ctx.db, other.key).links).toEqual([]);
    expect(searchIssues(ctx.db, { projectKeys: ['WEB'] }, { userId: 1 })).toEqual([]);
    // La clave queda libre para un proyecto nuevo.
    expect(makeProject(ctx, 'WEB').project.key).toBe('WEB');
  });
});
