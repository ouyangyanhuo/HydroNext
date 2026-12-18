/* eslint-disable no-await-in-loop */
import { NormalizedCase, STATUS } from '@hydrooj/common';
import { PassInfo } from '../checkers';
import { runFlow } from '../flow';
import { runPiped } from '../sandbox';
import signals from '../signals';
import { parse } from '../testlib';
import { Context, ContextSubTask } from './interface';

const judgeCase = (c: NormalizedCase) => async (ctx: Context, ctxSubtask: ContextSubTask) => {
    const { address_space_limit, process_limit } = ctx.session.getLang(ctx.lang);
    const maxPasses = ctx.config.multi_pass || 0;
    let pass = ctx.config.multi_pass ? 1 : 0;
    let state: PassInfo = { input: { src: c.input }, state: {}, dispose: () => Promise.resolve() };
    while (true) {
        const [{
            code, signalled, time, memory, status: userStatus, exitOrder,
        }, resInteractor] = await runPiped([
            {
                execute: ctx.executeUser.execute,
                copyIn: { ...ctx.executeUser.copyIn, ...state.state },
                time: c.time,
                memory: c.memory,
                addressSpaceLimit: address_space_limit,
                processLimit: process_limit,
            },
            {
                execute: `${ctx.executeInteractor.execute} /w/in /w/tout /w/out`,
                copyIn: {
                    in: state.input,
                    out: c.output ? { src: c.output } : { content: '' },
                    ...ctx.executeInteractor.copyIn,
                    ...state.state,
                },
                time: c.time * 2,
                memory: c.memory * 2,
                copyOut: ['/w/tout?'],
                copyOutCached: ['nextpass.in?', 'state.txt?'],
                env: {
                    ...ctx.env,
                    HYDRO_TESTCASE: c.id.toString(),
                    ...(pass ? { HYDRO_MULTI_PASS: pass.toString() } : {}),
                },
            },
        ], [
            { in: { index: 0, fd: 1 }, out: { index: 1, fd: 0 }, name: 'userToInteractor' },
            { in: { index: 1, fd: 1 }, out: { index: 0, fd: 0 }, name: 'interactorToUser' },
        ], undefined, `judgeCase[${c.id}${pass ? `#${pass}` : ''}]<${ctx.rid}>`);
        const dispose = resInteractor[Symbol.asyncDispose];
        // TODO handle tout (maybe pass to checker?)
        let status: number;
        let score = 0;
        let message: any = pass ? `[Pass ${pass}] ` : '';
        const timedOut = time > c.time || userStatus === STATUS.STATUS_TIME_LIMIT_EXCEEDED;
        const runtimeError = (code && code !== 13 /* Broken Pipe */) || (code === 13 && !resInteractor.code);
        // Older sandboxes omit the order. Never infer it from CPU times or a broken pipe.
        const interactorFirst = resInteractor.exitOrder === 1 && exitOrder === 2;
        const result = parse(resInteractor.stderr, c.score, ctx.config.detail);
        const earlyRejection = interactorFirst && result.status === STATUS.STATUS_WRONG_ANSWER
            && /^(?:wrong answer |wrong output format |partially correct \(\d|points \d|status\(\d+\))/.test(resInteractor.stderr)
            && !resInteractor.signalled
            && ![
                STATUS.STATUS_TIME_LIMIT_EXCEEDED, STATUS.STATUS_MEMORY_LIMIT_EXCEEDED,
                STATUS.STATUS_OUTPUT_LIMIT_EXCEEDED, STATUS.STATUS_SYSTEM_ERROR,
            ].includes(resInteractor.status)
            && (timedOut || runtimeError);
        if (timedOut && !earlyRejection) {
            status = STATUS.STATUS_TIME_LIMIT_EXCEEDED;
        } else if (memory > c.memory * 1024 || userStatus === STATUS.STATUS_MEMORY_LIMIT_EXCEEDED) {
            status = STATUS.STATUS_MEMORY_LIMIT_EXCEEDED;
        } else if (userStatus === STATUS.STATUS_OUTPUT_LIMIT_EXCEEDED) {
            status = STATUS.STATUS_OUTPUT_LIMIT_EXCEEDED;
        } else if (runtimeError && !earlyRejection) {
            status = STATUS.STATUS_RUNTIME_ERROR;
            if (ctx.config.detail === 'full') {
                if (code < 32 && signalled) message = signals[code];
                else message = { message: `${message}Your program returned {0}.`, params: [code] };
            }
        } else {
            status = result.status;
            score = result.score;
            if (earlyRejection && ctx.config.detail === 'full') {
                message += `${timedOut ? 'Time limit exceeded' : 'Runtime error'}, but interactor exited first with WA. `;
            }
            message += result.message;
            if (resInteractor.code && !(resInteractor.stderr || '').trim().length) {
                message += ` (Interactor exited with code ${resInteractor.code})`;
            }
            if (status === STATUS.STATUS_ACCEPTED && resInteractor.fileIds['nextpass.in']) {
                if (pass < maxPasses) {
                    state.dispose();
                    state = {
                        input: { fileId: resInteractor.fileIds['nextpass.in'] },
                        state: resInteractor.fileIds['state.txt'] ? { 'state.txt': { fileId: resInteractor.fileIds['state.txt'] } } : undefined,
                        dispose,
                    };
                    pass++;
                    continue;
                }
                status = STATUS.STATUS_SYSTEM_ERROR;
                score = 0;
                message = { message: 'Exceeded maximum number of passes ({0}).', params: [ctx.config.multi_pass] };
            }
        }
        dispose();
        state.dispose();
        return {
            id: c.id,
            subtaskId: ctxSubtask.subtask.id,
            status,
            score,
            time,
            memory,
            message,
        };
    }
};

export const judge = async (ctx: Context) => await runFlow(ctx, {
    compile: async () => {
        [ctx.executeUser, ctx.executeInteractor] = await Promise.all([
            ctx.compile(ctx.lang, ctx.code),
            ctx.compileLocalFile('interactor', ctx.config.interactor),
        ]);
    },
    judgeCase,
});
