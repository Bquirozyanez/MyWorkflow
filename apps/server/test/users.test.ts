import { describe, expect, it } from 'vitest';
import { getSettings, getUser, updateSettings } from '../src/modules/users/service';
import { makeCtx } from './helpers';

describe('ajustes del usuario', () => {
  it('por defecto: idioma predeterminado y tema claro', () => {
    const { db, userId } = makeCtx();
    expect(getSettings(db, userId)).toMatchObject({ language: 'default', theme: 'light' });
  });

  it('cambia idioma y tema por separado y valida los valores', () => {
    const { db, userId } = makeCtx();
    expect(updateSettings(db, userId, { language: 'en' })).toMatchObject({ language: 'en', theme: 'light' });
    expect(updateSettings(db, userId, { theme: 'dark' })).toMatchObject({ language: 'en', theme: 'dark' });
    expect(getSettings(db, userId)).toMatchObject({ language: 'en', theme: 'dark' });
    expect(() => updateSettings(db, userId, { language: 'fr' as never })).toThrow();
    expect(() => updateSettings(db, userId, { theme: 'sepia' as never })).toThrow();
  });

  it('nombre y apellido actualizan el nombre completo del usuario', () => {
    const { db, userId } = makeCtx();
    const before = getSettings(db, userId);
    expect(before.firstName).toBe(getUser(db, userId).name);
    updateSettings(db, userId, { firstName: ' Benjamín ', lastName: 'Quiroz' });
    expect(getSettings(db, userId)).toMatchObject({ firstName: 'Benjamín', lastName: 'Quiroz' });
    expect(getUser(db, userId).name).toBe('Benjamín Quiroz');
    updateSettings(db, userId, { lastName: '' });
    expect(getUser(db, userId).name).toBe('Benjamín');
    expect(() => updateSettings(db, userId, { firstName: '', lastName: '' })).toThrow('El nombre es obligatorio');
  });
});
