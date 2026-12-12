import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'bikeshop_theme';

function applyThemeToDocument(mode: ThemeMode): void {
    if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-bs-theme', mode);
    }
}

function getInitialTheme(): ThemeMode {
    try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === 'dark' || saved === 'light') {
            applyThemeToDocument(saved);
            return saved;
        }
    } catch {
        // Ignore storage read errors in restricted contexts.
    }
    applyThemeToDocument('light');
    return 'light';
}

function saveTheme(mode: ThemeMode): void {
    applyThemeToDocument(mode);
    try {
        localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
        // Ignore storage write errors.
    }
}

export interface ThemeState {
    mode: ThemeMode;
}

const initialState: ThemeState = {
    mode: getInitialTheme(),
};

const themeSlice = createSlice({
    name: 'theme',
    initialState,
    reducers: {
        toggleTheme(state) {
            state.mode = state.mode === 'light' ? 'dark' : 'light';
            saveTheme(state.mode);
        },
        setThemeMode(state, action: PayloadAction<ThemeMode>) {
            state.mode = action.payload;
            saveTheme(state.mode);
        },
    },
});

export const { toggleTheme, setThemeMode } = themeSlice.actions;
export default themeSlice.reducer;
