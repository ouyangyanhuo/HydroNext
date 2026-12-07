import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { after, test } from 'node:test';
import { getScratchpadDraftScope } from '../src/components/editor/draft-storage.ts';
import * as dateTime from '../src/utils/date-time.ts';
import { formatErrorMessage } from '../src/utils/error.ts';
import * as objectiveAnswers from '../src/utils/objective-answers.ts';

const addonMocks = {
    '@/components/common/addon-slots': {
        AccountMenuExtras: () => null, SettingsNavigationExtras: () => null,
        ProfileTabExtras: () => null, ProfilePanelExtras: () => null,
        RecordActionExtras: () => null, RecordContentExtras: () => null,
    },
    '@/components/user/avatar-view': { AvatarView: () => null },
    '@/registry/user-fields': { getUserExtensionFields: () => [] },
};
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<html><body></body></html>', { url: 'https://oj.example/d/team/contest/123/balloon', pretendToBeVisual: true });
const previous = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node,
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: (callback: () => void) => setTimeout(callback, 0), cancelAnimationFrame: clearTimeout,
    IS_REACT_ACT_ENVIRONMENT: true,
})) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
Object.defineProperty(dom.window.document, 'fonts', { value: { addEventListener() {}, removeEventListener() {}, ready: Promise.resolve() } });
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
after(() => {
    dom.window.close();
    for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete (globalThis as any)[key];
    }
});

const { act, createElement: h, StrictMode } = require('react');
const { createRoot } = require('react-dom/client');
const { MantineProvider } = require('@mantine/core');
let args: any = {};
let request: (url: string, init: any) => Promise<any> = async () => ({ ok: true, json: async () => ({}) });
const navigated: string[] = [];
const notices: any[] = [];
const navigate = async (url: string) => { navigated.push(url); };
const translate = (key: string, values: any = {}) => Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), key,
);
const mocks: Record<string, any> = {
    './problem_detail': { default: () => null },
    '@/components/problem/objective-answer-form': { ObjectiveAnswerForm: () => null, ObjectiveMarkdown: () => null },
    '@/utils/objective-answers': objectiveAnswers,
    'js-yaml': {
        dump: (value: any) => require('js-yaml').dump(JSON.parse(JSON.stringify(value))),
        load: (value: string) => require('js-yaml').load(value),
    },
    '@/hooks/use-time': { useDeadlinePassed: () => false },
    '@/hooks/use-i18n': { useI18n: () => ({ t: translate }) },
    './use-i18n': { useI18n: () => ({ t: translate }) },
    '@/hooks/use-build-url': { useBuildUrl: () => () => '/domain/search' },
    '@/context/page-data': { usePageData: () => ({ args }) },
    '@/context/router': { useNavigate: () => navigate },
    '@/utils/error': { formatErrorMessage },
    '@mantine/notifications': { notifications: { show: (notice: any) => notices.push(notice) } },
    '@/components/common/button': {
        Button: ({ children, loading, disabled, onClick, type = 'button' }: any) => h(
            'button', { type, disabled: loading || disabled, onClick }, children,
        ),
        UnstyledButton: ({ children, disabled, onClick, type = 'button', ...rest }: any) => h(
            'button', { type, disabled, onClick, ...rest }, children,
        ),
    },
    '@/components/common/select': {
        LongSelect: ({ disabled, value, onChange }: any) => h('select', {
            disabled, value, onChange: (event: any) => onChange(event.target.value),
        }, h('option', { value: '0' }, 'General')),
    },
    '@/components/common/page-header': {
        PageHeader: ({ back, children, title }: any) => h('header', null,
            back ? h('a', { href: back.href ?? `/${back.to}` }, back.label || 'Back') : null,
            title, children),
    },
    '@/components/feedback/error-banner': {
        ErrorBanner: ({ message }: any) => (message ? h('div', { role: 'alert' }, message) : null),
        SuccessBanner: ({ message }: any) => (message ? h('div', { role: 'status' }, message) : null),
    },
    '@/components/common/time-display': { TimeDisplay: () => null },
    '@/components/common/confirm-dialog': { ConfirmDialog: () => null },
    '@/components/common/responsive-sidebar': {
        ResponsiveSidebar: ({ children, className }: any) => h('div', { className }, children),
    },
    '@/components/link': { Link: ({ children }: any) => h('span', null, children) },
    '@/components/user/user-avatar': { UserAvatar: () => null },
    '@/components/user/user-link': { UserLink: () => null },
    '@/components/markdown/markdown-renderer': { MarkdownRenderer: ({ content }: any) => h('div', null, content) },
};

function component(path: string, overrides: Record<string, any> = {}, globals: Record<string, any> = {}) {
    const code = transformSync(readFileSync(new URL(path, import.meta.url), 'utf8'), {
        loader: 'tsx', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
    }).code;
    const module = { exports: {} as any };
    runInNewContext(code, {
        module, exports: module.exports, window: dom.window, AbortController, URL,
        FormData: dom.window.FormData,
        fetch: (url: string, init: any) => request(url, init),
        require: (id: string) => overrides[id] ?? mocks[id] ?? addonMocks[id] ?? require(id),
        ...globals,
    });
    return module.exports;
}

async function mount(element: any) {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const render = async (next: any) => { await act(async () => root.render(h(MantineProvider, null, next))); };
    await render(element);
    return {
        host,
        render,
        async close() {
            await act(async () => root.unmount());
            host.remove();
        },
    };
}
function button(text: string, scope: ParentNode = document) {
    const result = Array.from(scope.querySelectorAll('button')).find((element) => element.textContent === text
        || element.getAttribute('aria-label') === text);
    assert.ok(result, `Missing button: ${text}`);
    return result;
}
async function enter(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
    await act(async () => {
        const prototype = input.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
}

test('DateTimePicker edits date segments, steps through year and month views, and scrolls to a time', async () => {
    const { useState } = require('react');
    const { DateTimePicker } = component('../src/components/common/date-time-picker.tsx', {
        '@/components/common/button': {
            ...mocks['@/components/common/button'],
            ActionIcon: require('@mantine/core').ActionIcon,
            ButtonBase: 'button',
        },
        '@/utils/date-time': dateTime,
        './date-time-picker.css': {},
    });
    function Form() {
        const [date, setDate] = useState('');
        const [time, setTime] = useState('18:05');
        return h(DateTimePicker, {
            date: { label: 'Date', value: date, onChange: setDate },
            time: { label: 'Time', value: time, onChange: setTime },
            getToday: () => '2024-02-28',
        });
    }
    const view = await mount(h(MantineProvider, { env: 'test' }, h(Form)));
    const [year, month, day, time] = view.host.querySelectorAll('input');
    const keys = async (...strokes: string[]) => {
        for (const key of strokes) {
            // eslint-disable-next-line no-await-in-loop -- each digit commits before the next one is entered
            await act(async () => document.activeElement?.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true })));
        }
    };
    const dateInput = () => `${year.value}-${month.value}-${day.value}`;
    try {
        assert.equal(dateInput(), '2024-02-28');
        assert.equal(time.readOnly, true);
        await act(async () => year.focus());
        await keys('2', '0', '2', '6', '-');
        assert.equal(document.activeElement, month);
        await keys('1');
        assert.equal(month.value, '01');
        await keys('2', '-', '7');
        assert.equal(dateInput(), '2026-12-07');
        await act(async () => {
            month.focus();
            month.click();
        });
        await keys('1', '3', '3', '2');
        assert.equal(dateInput(), '2026-12-31');

        await act(async () => button('Choose date').click());
        await act(async () => button('December 2026 · Choose month').click());
        await act(async () => button('2026 · Choose year').click());
        await act(async () => button('2024').click());
        await act(async () => button('Feb').click());
        const lastDay = document.querySelector<HTMLButtonElement>('[role="grid"] button[tabindex="0"]');
        assert.equal(lastDay?.textContent, '29');
        await keys('ArrowLeft');
        assert.equal(document.activeElement?.textContent, '28');
        await act(async () => (document.activeElement as HTMLButtonElement).click());
        assert.equal(dateInput(), '2024-02-28');

        await act(async () => button('Choose date').click());
        const selectedDay = document.querySelector<HTMLButtonElement>('[role="grid"] [data-selected]');
        assert.ok(selectedDay);
        await act(async () => {
            selectedDay.focus();
            selectedDay.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        });
        const focusedDay = document.querySelector<HTMLButtonElement>('[role="grid"] button[tabindex="0"]');
        assert.equal(focusedDay?.textContent, '29');
        assert.equal(document.activeElement, focusedDay);
        await act(async () => focusedDay!.click());
        assert.equal(dateInput(), '2024-02-29');

        await act(async () => time.click());
        const [hours, minutes] = document.querySelectorAll<HTMLDivElement>('[role="radiogroup"]');
        assert.equal(hours.children.length, 24);
        assert.equal(minutes.children.length, 60);
        for (const [index, option] of Array.from(minutes.children).entries()) {
            Object.defineProperty(option, 'offsetTop', { value: index * 40 });
        }
        await act(async () => {
            minutes.scrollTop = 57 * 40;
            minutes.dispatchEvent(new dom.window.Event('scroll'));
        });
        assert.equal(time.value, '18:57');
        await act(async () => button('23', hours).click());
        assert.equal(time.value, '23:57');
        assert.equal(minutes.querySelector('[aria-checked="true"]')?.textContent, '57');
        await act(async () => button('57', minutes).focus());
        await keys('ArrowDown', 'Enter');
        assert.equal(time.value, '23:58');
        assert.equal(document.querySelector('[role="radiogroup"]'), null);
    } finally {
        await view.close();
    }
});

function deferred<T = any>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => { resolve = done; });
    return { promise, resolve };
}
const failure = { ok: false, json: async () => ({ error: { message: 'Denied' } }) };
mocks['@/components/common/form-dialog'] = component('../src/components/common/form-dialog.tsx');
mocks['@/components/contest/team-identity'] = component('../src/components/contest/team-identity.tsx', {
    '@/components/link': { Link: ({ children, params }: any) => h('a', { href: `/d/team/contest/team/${params.vuid}` }, children) },
});
const { canResume } = component('../src/utils/contest-resume.ts');
mocks['@/utils/contest-resume'] = { canResume };
const ContestUser = component('../src/pages/contest_user.tsx').default;
const ContestBalloon = component('../src/pages/contest_balloon.tsx').default;
const ContestClarification = component('../src/pages/contest_clarification.tsx').default;

test('管理员可恢复时间已放开但监考仍结束的参赛者，比赛或个人时限到期仍不可恢复', () => {
    const live = { proctorEnabled: true, endAt: new Date(Date.now() + 3600000) };
    assert.equal(canResume(live, { attend: 1, proctorEnded: true }), true);
    assert.equal(canResume(live, { attend: 1, proctorMembers: { 7: { proctorEnded: true } } }), true);
    assert.equal(canResume(live, { attend: 1, proctorEnded: false }), false);
    assert.equal(canResume({ ...live, proctorEnabled: false }, { attend: 1, proctorEnded: true }), false);
    assert.equal(canResume({ ...live, endAt: new Date(Date.now() - 1) }, { attend: 1, proctorEnded: true }), false);
    assert.equal(canResume({ ...live, duration: 1 }, { attend: 1, proctorEnded: true,
        startAt: new Date(Date.now() - 7200000) }), false);
    assert.equal(canResume(live, { attend: 0, proctorEnded: true }), false);
});

test('problem bulk download is available to creators without edit permission and isolates selections by domain', async () => {
    let domainId = 'team';
    const ProblemMain = component('../src/pages/problem_main.tsx', {
        '@/context/page-data': {
            usePageData: () => ({ args }), useUserContext: () => ({ _id: 3 }), useUiContext: () => ({ domainId }),
        },
        '@/context/router': { useNavigate: () => navigate, useRouterState: () => ({ loading: false }) },
        '@/hooks/use-build-url': { useBuildUrl: () => () => `/d/${domainId}/p` },
        '@/hooks/use-permission': { PERM: {}, useHasPerm: () => false, hasPermValue: () => false },
        '@/stores/session': { useSessionStore: { getState: () => ({ language: 'en' }) } },
        '@/utils/i18n-content': { extractLocalizedContent: (value: string) => value },
        '@/components/common/list-sort-select': { ListSortSelect: () => null },
        '@/components/common/paginator': { Paginator: () => null },
        '@/components/record/record-status-badge': { RecordStatusBadge: () => null },
        '@/components/common/data-table': component('../src/components/common/data-table.tsx', {
            './empty-state': { EmptyState: () => null }, '@/utils/stagger': { siblingIndexStyle: () => undefined },
        }),
        '@/components/common/button': { ...mocks['@/components/common/button'], ActionIcon: require('@mantine/core').ActionIcon },
    }).default;
    args = { canCreateProblem: true, canEditProblem: false, pdocs: [{ docId: 1 }, { docId: 2 }] };
    const response = deferred();
    let calls = 0;
    request = async (url, init) => {
        calls++;
        assert.equal(url, '/d/team/p');
        assert.deepEqual(JSON.parse(init.body), { operation: 'download', pids: [1] });
        return response.promise;
    };
    const view = await mount(h(ProblemMain));
    try {
        const selectAll = view.host.querySelector('thead input[aria-label="Select All"]') as HTMLInputElement;
        assert.ok(selectAll, 'select all is rendered in the table header');
        assert.equal(view.host.querySelector('header input[type="checkbox"]'), null);
        await act(async () => selectAll.click());
        assert.equal((view.host.querySelector('[aria-label="1"]') as HTMLInputElement).checked, true);
        assert.equal((view.host.querySelector('[aria-label="2"]') as HTMLInputElement).checked, true);
        await act(async () => selectAll.click());
        assert.equal(view.host.querySelector('button[aria-label="Download Selected"]'), null);
        await act(async () => (view.host.querySelector('[aria-label="1"]') as HTMLInputElement).click());
        assert.equal(selectAll.indeterminate, true);
        assert.equal(view.host.querySelector('button[aria-label="Delete"]'), null);
        assert.equal(button('Download Selected', view.host).textContent, '');
        assert.equal(button('Download Selected', view.host).querySelectorAll('svg').length, 1);
        await act(async () => {
            button('Download Selected', view.host).click();
            button('Download Selected', view.host).click();
        });
        assert.equal(calls, 1);
        assert.equal(button('Download Selected', view.host).disabled, true);
        await act(async () => response.resolve({ ...failure, headers: new Headers({ 'content-type': 'application/json' }) }));
        assert.equal(notices.at(-1)?.message, 'Denied');
        domainId = 'another';
        await view.render(h(ProblemMain));
        assert.equal(view.host.querySelector('button[aria-label="Download Selected"]'), null);
        assert.equal((view.host.querySelector('[aria-label="1"]') as HTMLInputElement).checked, false);
        args = { ...args, canCreateProblem: false, canEditProblem: true };
        await view.render(h(ProblemMain));
        await act(async () => (view.host.querySelector('[aria-label="1"]') as HTMLInputElement).click());
        assert.equal(view.host.querySelector('button[aria-label="Download Selected"]'), null);
        assert.equal(button('Delete', view.host).textContent, '');
        assert.equal(button('Delete', view.host).querySelectorAll('svg').length, 1);
        args = { ...args, canEditProblem: false };
        await view.render(h(ProblemMain));
        assert.equal(view.host.querySelector('[aria-label="1"]'), null);
        assert.equal(view.host.querySelector('[aria-label="Select All"]'), null);
    } finally {
        await view.close();
    }
});

test('team attendees use a team label and protected management link rather than a negative user profile', async () => {
    args = {
        tdoc: { title: 'Team contest', docId: 'contest' }, canManageTeams: true,
        tsdocs: [{ uid: -1000, displayName: 'Team Alpha', members: [2, 3] }, { uid: 7 }], udict: {},
    };
    const view = await mount(h(ContestUser));
    try {
        const rows = view.host.querySelectorAll('tbody tr');
        assert.equal(rows[0].querySelector('td')?.textContent, 'Team Participation');
        assert.equal(rows[1].querySelector('td')?.textContent, '7');
        assert.equal(view.host.querySelector('a[href="/d/team/contest/team/-1000"]')?.textContent, 'Team Alpha');
        assert.equal(view.host.querySelector('a[href*="/user/-1000"]'), null);
        args = { ...args, canManageTeams: false };
        await view.render(h(ContestUser));
        assert.equal(view.host.querySelector('a[href="/d/team/contest/team/-1000"]'), null);
        assert.ok(view.host.textContent?.includes('Team Alpha'));
    } finally { await view.close(); }
});

test('attendee failures retain the dialog and draft; pending submissions are locked and retry succeeds', async () => {
    args = { tdoc: { title: 'Contest' } };
    const response = deferred();
    let calls = 0;
    request = async () => {
        calls++;
        return response.promise;
    };
    const view = await mount(h(ContestUser));
    try {
        await act(async () => button('Add User', view.host).click());
        const input = document.querySelector('input:not([type="checkbox"])')! as HTMLInputElement;
        await enter(input, '1001, 1002');
        const form = document.querySelector('form')!;
        await act(async () => {
            form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
            form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
        });
        assert.equal(calls, 1);
        assert.ok(document.querySelector('fieldset')?.disabled);
        assert.equal(button('Cancel').disabled, true);
        await act(async () => response.resolve(failure));
        assert.equal(input.value, '1001, 1002');
        assert.ok(document.querySelector('[role="dialog"]'));
        assert.equal(document.querySelector('fieldset')?.disabled, false);
        assert.equal(notices.at(-1).title, 'Denied');
        request = async () => ({ ok: true, json: async () => ({}) });
        await act(async () => button('Add User', form).click());
        assert.equal(navigated.at(-1), '/d/team/contest/123/balloon');
        await act(async () => button('Add User', view.host).click());
        assert.equal((document.querySelector('input:not([type="checkbox"])') as HTMLInputElement).value, '');
    } finally { await view.close(); }
});

test('balloon polling updates locally, aborts on editing, and failed saves preserve custom colors', async () => {
    const intervals = new Map<number, () => void>();
    const originalSet = window.setInterval;
    const originalClear = window.clearInterval;
    let nextTimer = 0;
    window.setInterval = ((callback: () => void) => {
        intervals.set(++nextTimer, callback);
        return nextTimer;
    }) as any;
    window.clearInterval = ((id: number) => intervals.delete(id)) as any;
    args = {
        tdoc: { title: 'Contest', pids: [1], balloon: { 1: { name: 'Blue', color: '#0000ff' } }, beginAt: 1, endAt: Date.now() + 600000 },
        bdocs: [], pdict: {}, udict: {},
    };
    let getSignal!: AbortSignal;
    let delayed: ReturnType<typeof deferred> | null = null;
    request = async (_url, init) => {
        if (init.method === 'POST') return failure;
        getSignal = init.signal;
        if (delayed) return delayed.promise;
        return { ok: true, json: async () => ({ ...args, tdoc: { ...args.tdoc, title: 'Refreshed contest' } }) };
    };
    const navigationCount = navigated.length;
    const view = await mount(h(ContestBalloon));
    try {
        await act(async () => intervals.values().next().value!());
        assert.match(view.host.textContent!, /Refreshed contest/);
        assert.equal(navigated.length, navigationCount);
        delayed = deferred();
        await act(async () => intervals.values().next().value!());
        await act(async () => button('Set Color').click());
        assert.equal(getSignal.aborted, true);
        assert.equal(intervals.size, 0);
        await act(async () => delayed!.resolve({ ok: true, json: async () => ({ ...args, tdoc: { ...args.tdoc, title: 'Stale refresh' } }) }));
        assert.ok(!view.host.textContent!.includes('Stale refresh'));
        const inputs = document.querySelectorAll<HTMLInputElement>('[role="dialog"] input:not([type="color"])');
        await enter(inputs[0], '#123456');
        await enter(inputs[0], '#654321');
        await enter(inputs[1], 'Custom balloon');
        await act(async () => button('Save').click());
        assert.equal(inputs[0].value, '#654321');
        assert.equal(inputs[1].value, 'Custom balloon');
        assert.ok(document.querySelector('[role="dialog"]'));
        assert.equal(notices.at(-1).title, 'Denied');
        assert.equal(intervals.size, 0);
        request = async (_url, init) => ({ ok: true, json: async () => (init.method === 'POST' ? {} : args) });
        await act(async () => button('Save').click());
        assert.equal(intervals.size, 1);
        assert.equal(navigated.length, navigationCount);
        await act(async () => button('Set Color').click());
        const saved = document.querySelectorAll<HTMLInputElement>('[role="dialog"] input:not([type="color"])');
        assert.equal(saved[0].value, '#654321');
        assert.equal(saved[1].value, 'Custom balloon');
    } finally {
        await view.close();
        window.setInterval = originalSet;
        window.clearInterval = originalClear;
    }
});

test('clarification requests lock the editor and reply target; rejection preserves the draft for retry', async () => {
    args = { tdoc: { title: 'Contest' }, tcdocs: [{ _id: 'question', owner: 12, content: 'Question' }] };
    const response = deferred();
    let calls = 0;
    request = async () => {
        calls++;
        return response.promise;
    };
    const view = await mount(h(ContestClarification));
    try {
        await act(async () => button('Reply').click());
        const input = document.querySelector('textarea')!;
        await enter(input, 'Reply draft');
        await act(async () => {
            button('Submit').click();
            button('Submit').click();
        });
        assert.equal(calls, 1);
        assert.equal(input.disabled, true);
        assert.equal(button('Reply').disabled, true);
        assert.equal(button('Send Broadcast Message').disabled, true);
        assert.equal(button('Cancel').disabled, true);
        await act(async () => response.resolve(failure));
        assert.equal(input.value, 'Reply draft');
        assert.equal(input.disabled, false);
        assert.match(view.host.textContent!, /Reply #question/);
        request = async () => ({ ok: true, json: async () => ({}) });
        await act(async () => button('Submit').click());
        assert.equal(input.value, '');
    } finally { await view.close(); }
});

test('partial uploads identify committed and remaining files, refresh the list, and never report full success', async () => {
    let calls = 0;
    const { useFileUpload } = component('../src/hooks/use-file-upload.ts', {
        '@/utils/file-upload': {
            validateUploadFiles: () => undefined,
            uploadForm: async () => { if (++calls === 2) throw new Error('Network lost'); return { ok: true }; },
        },
    });
    const { FileDropzone } = component('../src/components/common/file-dropzone.tsx', {
        '@/hooks/use-file-upload': { useFileUpload },
    });
    let complete = 0;
    let partial: any;
    const view = await mount(h(FileDropzone, {
        action: '/files', onComplete: () => complete++, onPartialComplete: (result: any) => { partial = result; },
    }));
    try {
        await act(async () => {
            const drop = new dom.window.Event('drop', { bubbles: true, cancelable: true });
            const files = ['first.in', 'second.in', 'third.in'].map((name) => new dom.window.File(['test'], name));
            Object.defineProperty(drop, 'dataTransfer', { value: { files } });
            view.host.querySelector('[role="button"]')!.dispatchEvent(drop);
        });
        assert.equal(calls, 2);
        assert.equal(complete, 0);
        assert.equal(JSON.stringify(partial.uploaded), '["first.in"]');
        assert.equal(JSON.stringify(partial.remaining), '["second.in","third.in"]');
        assert.match(notices.at(-1).message, /1 files uploaded.*second.in.*Network lost/);
        assert.equal(notices.at(-1).autoClose, false);
    } finally { await view.close(); }
});

test('object URLs are released for StrictMode replay, replacement, clearing, and unmount', async () => {
    const created: string[] = [];
    const revoked: string[] = [];
    const { useObjectUrl } = component('../src/hooks/use-object-url.ts', {}, {
        URL: {
            createObjectURL: () => {
                const url = `blob:${created.length}`;
                created.push(url);
                return url;
            },
            revokeObjectURL: (url: string) => revoked.push(url),
        },
    });
    const Preview = ({ blob }: any) => h('span', null, useObjectUrl(blob));
    const first = new Blob(['first']);
    const second = new Blob(['second']);
    const view = await mount(h(StrictMode, null, h(Preview, { blob: first })));
    try {
        assert.equal(created.length - revoked.length, 1);
        await view.render(h(StrictMode, null, h(Preview, { blob: second })));
        assert.equal(created.length - revoked.length, 1);
        await view.render(h(StrictMode, null, h(Preview, { blob: null })));
        assert.equal(view.host.querySelector('span')!.textContent, '');
        assert.equal(created.length, revoked.length);
        await view.render(h(StrictMode, null, h(Preview, { blob: second })));
    } finally { await view.close(); }
    assert.deepEqual([...created].sort(), [...revoked].sort());
});

test('submitting and returning through record problem links retains the source navigation', async () => {
    const previousUrl = dom.window.location.href;
    const search = '?nav=list&page=3&q=category%3Agraph&sort=desc';
    dom.reconfigure({ url: `https://oj.example/d/team/p/P2/submit${search}` });
    const navigationUtils = component('../src/utils/problem-navigation.ts', {}, { URLSearchParams });
    const paths = { problem_detail: '/p/:pid', record_detail: '/record/:rid', problem_main: '/p', code_replay: '/record/:rid/replay' };
    const buildUrl = (route: string, params: any = {}, query: any = {}) => {
        const path = (paths[route] || `/${route}`).replace(/:(\w+)/g, (_, key) => params[key]);
        const qs = new URLSearchParams(query).toString();
        return `/d/team${path}${qs ? `?${qs}` : ''}`;
    };
    let socketUpdate: any = null;
    const overrides = {
        '@/utils/problem-navigation': navigationUtils,
        '@/hooks/use-build-url': { useBuildUrl: () => buildUrl },
        '@/hooks/use-current-user': { useCurrentUser: () => ({ _id: 2, codeLang: 'cc' }) },
        '@/hooks/use-record-socket': { useRecordSocket: () => socketUpdate },
        '@/hooks/use-permission': { PRIV: {}, useHasPriv: () => false },
        '@/context/page-data': { usePageData: () => ({ args }), useUiContext: () => ({}) },
        '@/components/common/confirm-dialog': component('../src/components/common/confirm-dialog.tsx'),
        '@/components/editor/code-editor': { CodeEditor: () => null },
        '@/components/editor/code-templates': { getCodeTemplate: () => 'int main() {}' },
        '@/components/editor/draft-storage': component('../src/components/editor/draft-storage.ts'),
        '@/components/record/code-replay': { CodeReplay: () => null },
        '@/components/record/record-status-badge': { RecordStatusBadge: () => null },
        '@/components/record/status-map': component('../src/components/record/status-map.ts'),
        '@/components/user/user-link': { UserLink: () => null },
        '@/components/link': { Link: ({ href, children }: any) => h('a', { href }, children) },
        '@/utils/i18n-content': { extractLocalizedContent: (value: string) => value },
        '@/utils/highlight': component('../src/utils/highlight.ts'),
        '@/utils/user-name': component('../src/utils/user-name.ts'),
        '@/registry/request-security': { protectedSubmissionHeaders: async () => ({}) },
        '@/utils/request': { formatRequestError: () => 'Failed' },
    };
    const Submit = component('../src/pages/problem_submit.tsx', overrides).default;
    const Record = component('../src/pages/record_detail.tsx', overrides, { URLSearchParams, Blob }).default;
    args = { pdoc: { docId: 2, pid: 'P2', title: 'Current problem' }, langs: { cc: { display: 'C++' } } };
    request = async () => ({ ok: true, json: async () => ({ rid: 'rid', redirect: '/record/rid' }) });
    const view = await mount(h(Submit));
    try {
        await act(async () => button('Submit', view.host).click());
        const recordUrl = navigated.at(-1)!;
        assert.ok(recordUrl.startsWith('/d/team/record/rid?problemNav='));
        dom.reconfigure({ url: `https://oj.example${recordUrl}` });
        args = { ...args, rdoc: { _id: 'rid', uid: 2, pid: 2, status: 1 } };
        await view.render(h(Record));
        socketUpdate = { status: 0, error: { name: 'RecordConnectionError' } };
        await view.render(h(Record));
        assert.match(view.host.querySelector('[role="alert"]')!.textContent!, /Live results disconnected/);
        assert.match(view.host.querySelector('[role="alert"]')!.textContent!, /last received results/);
        socketUpdate = { status: 1 };
        await view.render(h(Record));
        assert.equal(view.host.querySelector('[role="alert"]'), null, '收到实时结果后清除连接中断提示');
        const links = [...view.host.querySelectorAll<HTMLAnchorElement>('a[href^="/d/team/p/P2"]')];
        assert.equal(links.length, 2, 'both the heading and information-card problem links preserve navigation');
        for (const link of links) assert.equal(link.search, search);
        const neighbors = await navigationUtils.resolveProblemNavigation({
            problem: args.pdoc, search: links[0].search, buildUrl,
            load: async () => ({ pdocs: [{ docId: 1 }, args.pdoc, { docId: 3 }], ppcount: 3 }),
        });
        assert.equal(neighbors.previous.pid, 1);
        assert.equal(neighbors.next.pid, 3);
        dom.reconfigure({ url: `https://oj.example${recordUrl}&submissionSource=editor` });
        for (const status of [0, 2, 7, 20, 1, 8]) {
            socketUpdate = { status };
            // eslint-disable-next-line no-await-in-loop
            await view.render(h(Record));
            // eslint-disable-next-line no-await-in-loop
            await act(async () => button('Back', view.host).click());
            const target = new URL(navigated.at(-1)!, 'https://oj.example');
            assert.equal(target.pathname, '/d/team/p/P2');
            assert.equal(target.searchParams.get('page'), '3');
            assert.equal(target.searchParams.get('sort'), 'desc');
            assert.equal(target.searchParams.get('mode'), status === 1 ? null : 'code', 'use the latest WebSocket status, not the initial AC');
        }
        socketUpdate = null;
        args = { ...args, pdoc: { ...args.pdoc, config: { type: 'objective' } }, rdoc: {
            ...args.rdoc, code: '1: "001"\n5-1: [A, C]\n',
            testCases: [{ subtaskId: 1, id: null, status: 1, score: 20 }, { subtaskId: 5, id: 1, status: 2, score: 10 }],
        } };
        await view.render(h(Record));
        assert.match(view.host.textContent!, /#1/);
        assert.match(view.host.textContent!, /#5-1/);
        assert.match(view.host.textContent!, /001/);
        assert.match(view.host.textContent!, /A, C/);
        assert.doesNotMatch(view.host.textContent!, /Source Code|Time Cost|Memory Cost|Language/);
        assert.doesNotMatch(view.host.textContent!, /Clear Code/, 'objective answer drafts are separate');

        const contestId = '0123456789abcdef01234567';
        const problemId = 'abcdefabcdefabcdefabcdef';
        const key = getScratchpadDraftScope(2, 'team', problemId, contestId)!.cacheKey;
        const otherKeys = [
            getScratchpadDraftScope(2, 'team', problemId)!.cacheKey,
            getScratchpadDraftScope(2, 'team', '987654abcdef987654abcdef', contestId)!.cacheKey,
            getScratchpadDraftScope(2, 'other', problemId, contestId)!.cacheKey,
            getScratchpadDraftScope(3, 'team', problemId, contestId)!.cacheKey,
            `2/team/P2@${contestId}`, `${key}#lang`,
        ];
        const storage = dom.window.localStorage;
        args = {
            ...args, pdoc: { _id: problemId, docId: 2, pid: 'P2', title: 'Current problem' },
            tdoc: { docId: contestId }, rdoc: { _id: 'rid', uid: 2, domainId: 'team', code: 'Submitted source' },
        };
        for (const draftKey of [key, ...otherKeys]) storage.setItem(draftKey, 'preserved');
        let operationRequests = 0;
        request = async () => {
            operationRequests++;
            return { ok: true, json: async () => ({}) };
        };
        await view.render(h(Record));
        assert.doesNotMatch(view.host.textContent!, /Clear Code|Rejudge/, 'both actions require permission to rejudge');
        args = { ...args, canRejudge: true };
        await view.render(h(Record));
        await act(async () => button('Clear Code', view.host).click());
        assert.equal(storage.getItem(key), 'preserved', 'opening confirmation does not change the draft');
        await act(async () => button('Clear Code', document.querySelector('[role="dialog"]')!).click());
        assert.equal(storage.getItem(key), '');
        for (const draftKey of otherKeys) assert.equal(storage.getItem(draftKey), 'preserved');
        assert.match(view.host.textContent!, /Submitted source/);
        assert.equal(operationRequests, 0, 'changing local code must not submit an operation');
        assert.doesNotMatch(view.host.textContent!, /Clear Code/);
        assert.ok(button('Rejudge', view.host));
        await view.render(h(Record, { key: 'reopened-local' }));
        assert.doesNotMatch(view.host.textContent!, /Clear Code/, 'a local clear stays hidden when reopening this record');
        args = { ...args, rdoc: { ...args.rdoc, _id: 'peer-rid', uid: 3 }, canRejudge: true };
        dom.reconfigure({ url: 'https://oj.example/d/team/record/peer-rid' });
        await view.render(h(Record));
        assert.ok(button('Cancel Score', view.host));
        assert.doesNotMatch(view.host.textContent!, /Clear Code/, 'the server must grant the remote action');
        args = { ...args, udoc: { _id: 3, uname: 'Other' }, canClearSubmitterDraft: true };
        const remoteRequests: any[] = [];
        let rejectOperation = true;
        request = async (url, init) => {
            remoteRequests.push({ url, body: JSON.parse(init.body) });
            if (rejectOperation) return { ...failure, headers: new Headers({ 'Content-Type': 'application/json' }) };
            return { ok: true, headers: new Headers({ 'Content-Type': 'application/json' }), json: async () => ({ queued: true }) };
        };
        await view.render(h(Record));
        await act(async () => button('Clear Code', view.host).click());
        await act(async () => button('Clear Code', document.querySelector('[role="dialog"]')!).click());
        assert.ok(button('Clear Code', view.host), 'a rejected clear request can be retried');
        rejectOperation = false;
        await act(async () => button('Clear Code', document.querySelector('[role="dialog"]')!).click());
        assert.deepEqual(remoteRequests.at(-1), { url: '/d/team/record/peer-rid', body: { operation: 'clear_draft' } });
        assert.doesNotMatch(view.host.textContent!, /Clear Code/, 'a queued clear disappears before the page reloads');
        for (const draftKey of otherKeys) assert.equal(storage.getItem(draftKey), 'preserved');
        assert.equal(storage.getItem(key), '');

        socketUpdate = { rejudged: true, status: 0 };
        await view.render(h(Record));
        rejectOperation = true;
        await act(async () => button('Rejudge', view.host).click());
        assert.ok(button('Rejudge', view.host), 'failed rejudge remains retryable');
        rejectOperation = false;
        await act(async () => button('Rejudge', view.host).click());
        assert.ok(button('Rejudge', view.host), 'successful rejudge also remains available');
        assert.doesNotMatch(view.host.textContent!, /Clear Code/);
        assert.ok(button('Cancel Score', view.host));
        args = { ...args, detailRejudgeQueued: true, editorDraftResetQueued: true };
        await view.render(h(Record, { key: 'reopened-peer' }));
        assert.ok(button('Rejudge', view.host), 'legacy queue flags do not hide rejudge after reopening');
        assert.doesNotMatch(view.host.textContent!, /Clear Code/);
        args = { ...args, rdoc: { ...args.rdoc, _id: 'another-rid' }, editorDraftResetQueued: false };
        socketUpdate = null;
        await view.render(h(Record));
        assert.ok(button('Rejudge', view.host));
        assert.ok(button('Clear Code', view.host));
        storage.removeItem(`hydro:record-draft-cleared:v1:${JSON.stringify(['team', 'rid', 2])}`);
        for (const draftKey of [key, ...otherKeys]) storage.removeItem(draftKey);
    } finally {
        await view.close();
        dom.reconfigure({ url: previousUrl });
    }
});

test('problem editor mode survives remount and its entry/exit preserve URL context and existing history state', async () => {
    const previousUrl = dom.window.location.href;
    const search = '?nav=list&page=3&sort=desc';
    dom.reconfigure({ url: `https://oj.example/d/team/p/P2${search}` });
    dom.window.history.replaceState({ retained: true }, '', dom.window.location.href);
    const updates: any[] = [];
    let viewerId = 7;
    args = {
        pdoc: { docId: 2, pid: 'P2', title: 'Problem', content: '', config: {} },
        statements: [
            { name: 'main.md', lang: 'en', content: 'First statement' },
            { name: 'notes.md', lang: 'en', content: 'Additional statement' },
            { name: 'custom.demo', lang: 'en', content: 'Raw plugin statement' },
            { name: 'zh.md', lang: 'zh', content: '中文题面' },
        ],
        renderedStatements: { 'custom.demo': 'Rendered plugin statement' },
        rdoc: { _id: '1234567890abcdef12345678', lang: 'cc', code: 'old C++ submission', status: 1 },
        canSubmitProblem: true, canEditProblem: false,
    };
    const Page = component('../src/pages/problem_detail.tsx', {
        '@/utils/problem-navigation': component('../src/utils/problem-navigation.ts', {}, { URLSearchParams }),
        '@/utils/lang-display': { getLangDisplay: (value: string) => value },
        '@/utils/i18n-content': { extractLocalizedContent: (value: string) => value },
        '@/hooks/use-current-user': { useIsLoggedIn: () => viewerId > 0 },
        '@/hooks/use-permission': { PERM: {}, PRIV: {}, hasPermValue: () => false, hasPrivValue: () => false, useHasPerm: () => false },
        '@/stores/session': { useSessionStore: (select: any) => select({ language: 'en' }) },
        '@/context/page-data': {
            usePageData: () => ({ args }), useUiContext: () => ({ domainId: 'team', codeLang: 'cc' }),
            useUserContext: () => ({ _id: viewerId, codeLang: 'py' }),
            useSetPageData: () => (update: any, preserve: boolean) => updates.push({ data: update({ args }), preserve }),
        },
        '@/components/common/problem-navigation': { ProblemNavigation: () => null },
        '@/components/common/file-preview-modal': { FilePreviewModal: () => null },
        '@/components/common/form-dialog': { FormDialog: () => null },
        '@/components/record/record-status-badge': { RecordStatusBadge: () => null },
        '@/components/common/addon-slots': { ProblemPageExtras: () => null },
        '@/components/markdown/markdown-renderer': { MarkdownRenderer: ({ content, enableCodeCopy }: any) => h('div', null,
            content, enableCodeCopy ? h('button', { 'data-code-copy': true }, 'Copy code') : null) },
        '@/components/editor/submission-context': component('../src/components/editor/submission-context.ts', {}, { URLSearchParams }),
        '@/components/editor/scratchpad': {
            Scratchpad: ({ onClose, statement, defaultLang }: any) => h('section', { 'data-editor': true, 'data-default-lang': defaultLang },
                statement, h('button', { onClick: onClose }, 'Close editor')),
        },
    }, { URLSearchParams, document: dom.window.document }).default;
    // Exercise the existing View Transition callback without requiring a real browser animation.
    const transitionDocument = dom.window.document as any;
    transitionDocument.startViewTransition = (update: () => void) => {
        update();
        return { finished: Promise.resolve() };
    };
    const view = await mount(h(Page));
    try {
        assert.match(view.host.textContent || '', /First statement/);
        assert.match(view.host.textContent || '', /Additional statement/);
        assert.match(view.host.textContent || '', /Rendered plugin statement/);
        assert.doesNotMatch(view.host.textContent || '', /Raw plugin statement/);
        assert.doesNotMatch(view.host.textContent || '', /中文题面/);
        const hasCopyProblem = () => [...document.querySelectorAll('button')].some((element) => element.textContent === 'Copy');
        assert.equal(hasCopyProblem(), false, 'being logged in does not grant permission to copy a problem');
        args = { ...args, canEditProblem: true };
        await view.render(h(Page));
        assert.equal(hasCopyProblem(), true, 'problem editors retain the copy action');
        args = { ...args, canEditProblem: false };
        await view.render(h(Page));
        assert.equal(hasCopyProblem(), false);
        const length = dom.window.history.length;
        await act(async () => button('Enter Online Programming Mode', view.host).click());
        assert.ok(view.host.querySelector('[data-editor]'));
        assert.equal(view.host.querySelector('[data-editor]')!.getAttribute('data-default-lang'), 'py',
            'fresh user preferences take priority over stale UiContext defaults');
        assert.equal(view.host.querySelectorAll('[data-code-copy]').length, 3,
            'ordinary submitters can copy statement code without problem edit permission');
        args = { ...args, canSubmitProblem: false };
        await view.render(h(Page));
        assert.equal(view.host.querySelector('[data-code-copy]'), null, 'viewing a statement alone does not grant the copy control');
        args = { ...args, canEditProblem: true };
        await view.render(h(Page));
        assert.equal(view.host.querySelector('[data-code-copy]'), null, 'edit permission cannot replace submission permission');
        args = { ...args, canSubmitProblem: true };
        await view.render(h(Page));
        assert.ok(view.host.querySelector('[data-code-copy]'), 'editors with submission permission retain the copy control');
        viewerId = 0;
        await view.render(h(Page));
        assert.equal(view.host.querySelector('[data-code-copy]'), null, 'guests cannot inherit a copy control from stale page permissions');
        viewerId = 7;
        const originalStatements = args.statements;
        args = { ...args, canEditProblem: false, statements: undefined, pdoc: { ...args.pdoc, content: 'Legacy statement' } };
        await view.render(h(Page));
        assert.equal(view.host.querySelectorAll('[data-code-copy]').length, 1, 'legacy statement content uses the same submission gate');
        args = { ...args, statements: originalStatements };
        await view.render(h(Page));
        assert.equal(dom.window.location.search, `${search}&mode=code`);
        assert.equal(dom.window.history.length, length + 1);
        assert.equal(dom.window.history.state.retained, true);
        assert.equal(updates.at(-1).preserve, true);
        assert.equal(updates.at(-1).data.url, `/d/team/p/P2${search}&mode=code`);
        await view.render(h(Page, { key: 'restored-page' }));
        assert.ok(view.host.querySelector('[data-editor]'), 'restoring this URL must reopen the editor');
        await act(async () => button('Close editor', view.host).click());
        assert.equal(dom.window.location.search, search);
        assert.equal(view.host.querySelector('[data-editor]'), null);
        assert.equal(view.host.querySelector('[data-code-copy]'), null, 'copy controls remain scoped to online programming mode');
        assert.ok(button('Enter Online Programming Mode', view.host));
        args = { ...args, canViewProblemFiles: true, pdoc: { ...args.pdoc, data: [], config: { type: 'objective', count: 3 } } };
        await view.render(h(Page, { key: 'objective' }));
        assert.ok(view.host.querySelector('.hydro-objective-sidebar'), 'objective actions remain available in the sticky sidebar');
        assert.doesNotMatch(view.host.textContent!, /This problem has no testdata\./,
            'objective questions use configured answers instead of input/output files');
        assert.equal(view.host.querySelector('[data-editor]'), null);
        args = { ...args, pdoc: { ...args.pdoc, config: { type: 'objective', count: 0 } } };
        await view.render(h(Page));
        assert.match(view.host.textContent!, /This problem has no testdata\./,
            'an objective question with no configured answers still needs attention');
        args = { ...args, pdoc: { ...args.pdoc, config: { type: 'default', count: 0 } } };
        await view.render(h(Page));
        assert.equal(view.host.querySelector('.hydro-objective-sidebar'), null);
        assert.match(view.host.textContent!, /This problem has no testdata\./);
    } finally {
        await view.close();
        delete transitionDocument.startViewTransition;
        dom.reconfigure({ url: previousUrl });
    }
});

test('the config editor never substitutes the public problem summary for a missing raw config file', async () => {
    args = {
        pdoc: { docId: 2, pid: 'P2', config: { type: 'default', count: 0, memoryMin: 256, langs: ['cc'] } },
        config: '', testdata: [],
    };
    const Page = component('../src/pages/problem_config.tsx', {
        '@/components/common/file-dropzone': { FileDropzone: () => null },
        '@/components/common/file-preview-modal': { FilePreviewModal: () => null },
        '@/components/common/select': { ...mocks['@/components/common/select'], TagMultiSelect: () => null },
        '@/components/editor/code-editor': { CodeEditor: ({ value }: any) => h('textarea', { 'data-config': true, value, readOnly: true }) },
        '@/utils/lang-display': { getLangDisplay: (value: string) => value, LANG_DISPLAY: {} },
    }).default;
    const view = await mount(h(Page));
    try {
        assert.equal(view.host.querySelector<HTMLTextAreaElement>('[data-config]')!.value, '');
        args = { ...args, config: 'type: objective\nanswers:\n  1: [1024, 100]\n' };
        await view.render(h(Page, { key: 'raw-config' }));
        assert.equal(view.host.querySelector<HTMLTextAreaElement>('[data-config]')!.value, args.config);
        assert.doesNotMatch(view.host.querySelector<HTMLTextAreaElement>('[data-config]')!.value, /memoryMin|count:|langs:/);
    } finally { await view.close(); }
});

test('problem editing retains unmodified statement files and languages when saving a text change', async () => {
    const previousRequest = request;
    const saved: any[] = [];
    const entries = [
        { name: 'main.md', lang: 'en', content: 'Original statement' },
        { name: 'notes.md', lang: 'en', content: 'Extra notes' },
        { name: 'zh.pdf', lang: 'zh', file: '题面.pdf' },
    ];
    args = {
        pdoc: { docId: 2, pid: 'P2', title: 'Problem', content: '', tag: [], additional_file: [{ name: '题面.pdf' }] },
        statementsJSON: JSON.stringify(entries), statementLangs: { en: 'English', zh: '中文' },
    };
    request = async (_, init) => {
        saved.push(JSON.parse(init.body));
        return { ok: true, json: async () => ({ redirect: '/d/team/p/P2' }) };
    };
    const Page = component('../src/pages/problem_edit.tsx', {
        '@/components/common/button': { ...mocks['@/components/common/button'], ButtonBase: (props: any) => h('button', props) },
        '@/components/common/file-dropzone': { FileDropzone: () => null },
        '@/components/common/file-preview-modal': { FilePreviewModal: () => null },
        '@/components/editor/markdown-editor': {
            MarkdownEditor: ({ value, onChange }: any) => h('textarea', { value, onChange: (event: any) => onChange(event.target.value) }),
        },
        '@/stores/session': { useSessionStore: (select: any) => select({ language: 'en' }) },
        '@/utils/i18n-content': { extractLocalizedContent: (value: string) => value },
    }).default;
    const view = await mount(h(Page));
    try {
        const editors = [...view.host.querySelectorAll('textarea')];
        assert.equal(editors.length, 2);
        assert.equal(editors[1].value, 'Extra notes');
        await enter(editors[0], 'Updated statement');
        await act(async () => button('Update', view.host).click());
        assert.equal(saved.length, 1);
        assert.deepEqual(JSON.parse(saved[0].content), [
            { ...entries[0], content: 'Updated statement' }, entries[1], entries[2],
        ]);
    } finally {
        await view.close();
        request = previousRequest;
    }
});

test('problem navigation aborts outgoing requests and never displays stale neighbors after switching domains', async () => {
    const previousUrl = dom.window.location.href;
    dom.reconfigure({ url: 'https://oj.example/d/team/p/1?nav=list&page=1' });
    let domainId = 'team';
    args = { pdoc: { docId: 1 } };
    const pending: { response: ReturnType<typeof deferred>, signal: AbortSignal }[] = [];
    request = async (_url, init) => {
        const response = deferred();
        pending.push({ response, signal: init.signal });
        return response.promise;
    };
    const buildUrl = (route: string, params: any = {}) => `/d/${domainId}/${route === 'problem_main' ? 'p' : `p/${params.pid}`}`;
    const { ProblemNavigation } = component('../src/components/common/problem-navigation.tsx', {
        './button': mocks['@/components/common/button'],
        '@/utils/problem-navigation': component('../src/utils/problem-navigation.ts', {}, { URLSearchParams }),
        '@/utils/i18n-content': { extractLocalizedContent: (value: string) => value },
        '@/stores/session': { useSessionStore: (select: any) => select({ language: 'en' }) },
        '@/hooks/use-build-url': { useBuildUrl: () => buildUrl },
        '@/context/page-data': {
            usePageData: () => ({ args }), useUiContext: () => ({ domainId }), useUserContext: () => ({ _id: 2 }),
        },
    });
    const view = await mount(h(ProblemNavigation));
    try {
        assert.equal(view.host.querySelectorAll('.hydro-problem-nav-skeleton').length, 2);
        assert.doesNotMatch(view.host.textContent!, /Problem List/);
        assert.doesNotMatch(view.host.textContent!, /No other problems/);
        domainId = 'other';
        args = { pdoc: { docId: 2 } };
        await view.render(h(ProblemNavigation));
        assert.equal(pending[0].signal.aborted, true);
        await act(async () => pending[1].response.resolve({
            ok: true, json: async () => ({ pdocs: [{ docId: 2 }, { docId: 4, title: 'New target' }], ppcount: 1 }),
        }));
        assert.match(view.host.textContent!, /New target/);
        assert.match(view.host.textContent!, /No previous problem/);
        assert.doesNotMatch(view.host.textContent!, /(?<!No )Previous problem/);
        assert.match(view.host.textContent!, /Next problem/);
        await act(async () => pending[0].response.resolve({
            ok: true, json: async () => ({ pdocs: [{ docId: 1 }, { docId: 3, title: 'Old target' }], ppcount: 1 }),
        }));
        assert.doesNotMatch(view.host.textContent!, /Old target/);
        args = { pdoc: { docId: 4 } };
        await view.render(h(ProblemNavigation));
        await act(async () => pending[2].response.resolve({
            ok: true, json: async () => ({ pdocs: [{ docId: 2 }, { docId: 4 }], ppcount: 1 }),
        }));
        assert.match(view.host.textContent!, /Previous problem/);
        assert.match(view.host.textContent!, /No next problem/);
        assert.doesNotMatch(view.host.textContent!, /(?<!No )Next problem/);
        args = { pdoc: { docId: 5 } };
        await view.render(h(ProblemNavigation));
        await act(async () => pending[3].response.resolve({
            ok: true, json: async () => ({ pdocs: [{ docId: 5 }], ppcount: 1 }),
        }));
        assert.match(view.host.textContent!, /No other problems/);
        assert.doesNotMatch(view.host.textContent!, /Previous problem|Next problem/);
    } finally {
        await view.close();
        dom.reconfigure({ url: previousUrl });
    }
    assert.ok(pending.every((entry) => entry.signal.aborted));
});

test('PDF preview renders one page at a time and cancels the outgoing page when switching', async () => {
    const loadedPages: number[] = [];
    const cleaned: number[] = [];
    const cancelled: number[] = [];
    let signal!: AbortSignal;
    const { PdfViewer } = component('../src/components/common/pdf-viewer.tsx', {
        '@/utils/pdf-preview': {
            loadPdfDocument: async (_url: string, nextSignal: AbortSignal) => {
                signal = nextSignal;
                return { numPages: 100, getPage: async (page: number) => {
                    loadedPages.push(page);
                    return {
                        getViewport: ({ scale }: any) => ({ width: 600 * scale, height: 800 * scale }),
                        render: () => ({ promise: Promise.resolve(), cancel: () => cancelled.push(page) }),
                        cleanup: () => cleaned.push(page),
                    };
                } };
            },
        },
    });
    const view = await mount(h(PdfViewer, { url: '/large.pdf' }));
    try {
        assert.deepEqual(loadedPages, [1]);
        assert.equal(view.host.querySelectorAll('canvas').length, 1);
        const previousCanvas = view.host.querySelector('canvas')!;
        await act(async () => button('2').click());
        assert.deepEqual(loadedPages, [1, 2]);
        assert.equal(view.host.querySelectorAll('canvas').length, 1);
        assert.equal(previousCanvas.width, 0);
        assert.deepEqual(cleaned, [1, 2]);
        assert.deepEqual(cancelled, [1]);
    } finally { await view.close(); }
    assert.equal(signal.aborted, true);
});
