// ==LICENSE-BEGIN==
// Copyright 2017 European Digital Reading Lab. All rights reserved.
// Licensed to the Readium Foundation under one or more contributor license agreements.
// Use of this source code is governed by a BSD-style license
// that can be found in the LICENSE file exposed on Github (readium) in the project repository.
// ==LICENSE-END==

import * as React from "react";

import { IStringMap } from "@r2-shared-js/models/metadata-multilang";

import { MiniLocatorExtended } from "readium-desktop/common/redux/states/locatorInitialState";
import { PublicationView } from "readium-desktop/common/views/publication";
import * as stylesReader from "readium-desktop/renderer/assets/styles/reader-app.scss";
import { Publication as R2Publication } from "@r2-shared-js/models/publication";

interface IProps {
    currentLocation: MiniLocatorExtended | undefined;
    divinaContinousEqualTrue: boolean;
    divinaNumberOfPages: number;
    isDivina: boolean;
    isPdf: boolean;
    pdfNumberOfPages: number | undefined;
    publicationView: PublicationView;
    publicationIdentifier: string;
    r2Publication: R2Publication | undefined;
}

const QUESTION = "What do you think about what you've read so far?";
const ESTIMATED_CHARS_PER_RENDERED_PAGE = 1800;

interface IDynamicPagePosition {
    currentPage?: number;
    globalProgression?: number;
    helper?: string;
    isEstimated: boolean;
    label: string;
    totalPages?: number;
}

interface ISessionStats {
    maxProgression?: number;
    publicationIdentifier: string;
    startProgression?: number;
    startedAt: number;
}

const readLangString = (value: string | IStringMap | undefined): string => {
    if (!value) {
        return "";
    }

    if (typeof value === "string") {
        return value;
    }

    const firstValue = Object.values(value).find((entry) => !!entry);
    if (typeof firstValue === "string") {
        return firstValue;
    }

    return "";
};

const readLangStringList = (values: Array<string | IStringMap> | undefined): string => {
    if (!values?.length) {
        return "";
    }

    return values
        .map(readLangString)
        .filter((value) => !!value)
        .join(", ");
};

const clampProgression = (value: number | undefined): number | undefined => {
    if (typeof value !== "number" || value < 0) {
        return undefined;
    }

    return Math.min(value, 1);
};

const formatPercent = (value: number | undefined): string => {
    const progression = clampProgression(value);
    return typeof progression === "number" ? `${Math.round(progression * 100)}%` : "";
};

const formatNumber = (value: number): string => new Intl.NumberFormat().format(value);

const readNumber = (value: number | string | undefined): number | undefined => {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === "string") {
        const parsed = parseInt(value, 10);
        return Number.isFinite(parsed) ? parsed : undefined;
    }

    return undefined;
};

const readEpubPage = (
    currentLocation: MiniLocatorExtended,
    r2Publication: R2Publication | undefined,
): string | undefined => {
    if (currentLocation.epubPage?.trim()) {
        return currentLocation.epubPage;
    }

    if (!currentLocation.epubPageID || !r2Publication?.PageList) {
        return undefined;
    }

    const page = r2Publication.PageList.find((entry) => {
        return entry.Title && entry.Href && entry.Href.endsWith(`#${currentLocation.epubPageID}`);
    });
    return page?.Title;
};

const average = (values: number[]): number | undefined => {
    if (!values.length) {
        return undefined;
    }

    return values.reduce((total, value) => total + value, 0) / values.length;
};

const readGlobalProgression = (
    currentLocation: MiniLocatorExtended | undefined,
    isPdf: boolean,
    isDivina: boolean,
    r2Publication: R2Publication | undefined,
    pdfNumberOfPages: number | undefined,
    divinaNumberOfPages: number,
    divinaContinousEqualTrue: boolean,
): number | undefined => {
    const locator = currentLocation?.locator;
    if (!locator) {
        return undefined;
    }

    const href = locator.href;
    const localProgression = clampProgression(locator.locations?.progression);
    const position = locator.locations?.position;
    const spine = r2Publication?.Spine || [];

    if (isPdf && href) {
        const pageNumber = readNumber(href);
        const totalPages = pdfNumberOfPages || readNumber(r2Publication?.Metadata?.NumberOfPages);
        return pageNumber && totalPages ? clampProgression(pageNumber / totalPages) : undefined;
    }

    if (isDivina) {
        const totalProgression = clampProgression((locator.locations as any).totalProgression);
        if (typeof totalProgression === "number") {
            return totalProgression;
        }

        const totalPages = divinaContinousEqualTrue ? spine.length : divinaNumberOfPages;
        return typeof position === "number" && totalPages ? clampProgression((position + 1) / totalPages) : localProgression;
    }

    if (spine.length && href) {
        const spineIndex = spine.findIndex((spineLink) => spineLink.Href === href);
        if (spineIndex >= 0) {
            return clampProgression((spineIndex + (localProgression || 0)) / spine.length);
        }
    }

    return localProgression;
};

const readDynamicPagePosition = (
    currentLocation: MiniLocatorExtended | undefined,
    isPdf: boolean,
    isDivina: boolean,
    r2Publication: R2Publication | undefined,
    pdfNumberOfPages: number | undefined,
    divinaNumberOfPages: number,
    divinaContinousEqualTrue: boolean,
    observedSectionPageCounts: Record<string, number>,
): IDynamicPagePosition => {
    const locator = currentLocation?.locator;
    const globalProgression = readGlobalProgression(
        currentLocation,
        isPdf,
        isDivina,
        r2Publication,
        pdfNumberOfPages,
        divinaNumberOfPages,
        divinaContinousEqualTrue,
    );

    if (!locator) {
        return {
            isEstimated: true,
            label: "Page not available yet",
        };
    }

    const href = locator.href;
    const spine = r2Publication?.Spine || [];

    if (isPdf && href) {
        const currentPage = readNumber(href);
        const totalPages = pdfNumberOfPages || readNumber(r2Publication?.Metadata?.NumberOfPages);
        return currentPage && totalPages ? {
            currentPage,
            globalProgression,
            isEstimated: false,
            label: `${currentPage} / ${totalPages}`,
            totalPages,
        } : {
            globalProgression,
            isEstimated: false,
            label: `PDF page ${href}`,
        };
    }

    if (isDivina) {
        const totalPages = divinaContinousEqualTrue ? spine.length : divinaNumberOfPages;
        const currentPage = typeof locator.locations?.position === "number"
            ? locator.locations.position + 1
            : globalProgression && totalPages
                ? Math.max(1, Math.ceil(globalProgression * totalPages))
                : undefined;

        return currentPage && totalPages ? {
            currentPage,
            globalProgression,
            isEstimated: false,
            label: `${currentPage} / ${totalPages}`,
            totalPages,
        } : {
            globalProgression,
            isEstimated: true,
            label: "Page not available yet",
        };
    }

    const paginationInfo = currentLocation.paginationInfo;
    const spineIndex = spine.findIndex((spineLink) => spineLink.Href === href);
    const totalColumns = readNumber(paginationInfo?.totalColumns);
    const currentColumn = readNumber(paginationInfo?.currentColumn);

    if (spine.length && spineIndex >= 0 && totalColumns && typeof currentColumn === "number") {
        const observedValues = Object.values(observedSectionPageCounts).filter((value) => value > 0);
        const averageObservedPages = average(observedValues) || totalColumns;
        const estimatedTotalPages = Math.max(1, Math.round(spine.reduce((total, spineLink) => {
            return total + (observedSectionPageCounts[spineLink.Href] || averageObservedPages);
        }, 0)));
        const estimatedPagesBefore = spine.slice(0, spineIndex).reduce((total, spineLink) => {
            return total + (observedSectionPageCounts[spineLink.Href] || averageObservedPages);
        }, 0);
        const currentPage = Math.min(
            estimatedTotalPages,
            Math.max(1, Math.round(estimatedPagesBefore + currentColumn + 1)),
        );
        const observedCount = observedValues.length;

        return {
            currentPage,
            globalProgression,
            helper: observedCount > 1
                ? `Estimated from ${observedCount} rendered sections`
                : "Estimated from current rendered section",
            isEstimated: true,
            label: `~${currentPage} / ~${estimatedTotalPages}`,
            totalPages: estimatedTotalPages,
        };
    }

    const pageListTotal = r2Publication?.PageList?.length || undefined;
    if (pageListTotal && globalProgression) {
        const currentPage = Math.max(1, Math.ceil(globalProgression * pageListTotal));
        return {
            currentPage,
            globalProgression,
            helper: "Based on the EPUB page list",
            isEstimated: false,
            label: `${currentPage} / ${pageListTotal}`,
            totalPages: pageListTotal,
        };
    }

    return {
        globalProgression,
        helper: globalProgression ? `${formatPercent(globalProgression)} through book` : undefined,
        isEstimated: true,
        label: "Page estimate pending",
    };
};

const readSessionCharacterStats = (
    dynamicPagePosition: IDynamicPagePosition,
    sessionStats: ISessionStats,
): { helper: string; label: string } => {
    const totalPages = dynamicPagePosition.totalPages;
    const startProgression = sessionStats.startProgression;
    const maxProgression = sessionStats.maxProgression;

    if (!totalPages || typeof startProgression !== "number" || typeof maxProgression !== "number") {
        return {
            helper: "Waiting for rendered page data",
            label: "Not available yet",
        };
    }

    const startPage = Math.max(1, Math.floor(startProgression * totalPages) + 1);
    const maxPage = Math.max(startPage, Math.floor(maxProgression * totalPages) + 1);
    const processedPages = Math.max(1, maxPage - startPage + 1);
    const processedChars = processedPages * ESTIMATED_CHARS_PER_RENDERED_PAGE;

    return {
        helper: `${formatNumber(processedPages)} rendered page${processedPages === 1 ? "" : "s"} since this reader opened`,
        label: `~${formatNumber(processedChars)} chars`,
    };
};

const formatRoughPosition = (
    currentLocation: MiniLocatorExtended | undefined,
    isPdf: boolean,
    isDivina: boolean,
    r2Publication: R2Publication | undefined,
    pdfNumberOfPages: number | undefined,
    divinaNumberOfPages: number,
    divinaContinousEqualTrue: boolean,
): string => {
    const locator = currentLocation?.locator;
    if (!locator) {
        return "Position not available yet";
    }

    const href = locator.href;
    const localProgression = clampProgression(locator.locations?.progression);
    const position = locator.locations?.position;
    const spine = r2Publication?.Spine || [];

    if (isPdf && href) {
        const pageNumber = readNumber(href);
        const totalPages = pdfNumberOfPages || readNumber(r2Publication?.Metadata?.NumberOfPages);
        const pageLabel = pageNumber ? `${pageNumber}` : href;
        const globalProgression = pageNumber && totalPages ? formatPercent(pageNumber / totalPages) : "";

        return `PDF page ${pageLabel}${totalPages ? ` of ${totalPages}` : ""}${globalProgression ? ` (${globalProgression} through book)` : ""}`;
    }

    if (isDivina && typeof position === "number") {
        const totalProgression = clampProgression((locator.locations as any).totalProgression) ?? localProgression;
        const totalPages = divinaContinousEqualTrue ? spine.length : divinaNumberOfPages;
        const pageNumber = divinaContinousEqualTrue && totalProgression && spine.length
            ? Math.max(1, Math.ceil(totalProgression * spine.length))
            : position + 1;
        const globalProgression = formatPercent(totalProgression);

        return `Page ${pageNumber}${totalPages ? ` of ${totalPages}` : ""}${globalProgression ? ` (${globalProgression} through book)` : ""}`;
    }

    if (spine.length && href) {
        const spineIndex = spine.findIndex((spineLink) => spineLink.Href === href);
        if (spineIndex >= 0) {
            const globalProgression = formatPercent((spineIndex + (localProgression || 0)) / spine.length);
            const epubPage = readEpubPage(currentLocation, r2Publication);
            const title = locator.title || spine[spineIndex].Title;
            const parts = [
                epubPage ? `EPUB page ${epubPage}` : undefined,
                `section ${spineIndex + 1} of ${spine.length}`,
                title ? `${title}` : undefined,
                globalProgression ? `${globalProgression} through book` : undefined,
            ].filter(Boolean);

            return parts.join(", ");
        }
    }

    if (locator.title) {
        return locator.title;
    }

    if (href) {
        return href;
    }

    return "Position not available yet";
};

const storageKey = (publicationIdentifier: string) => `booktalk.checkpoint.${publicationIdentifier}`;

export const BookTalkPanel: React.FC<IProps> = ({
    currentLocation,
    divinaContinousEqualTrue,
    divinaNumberOfPages,
    isDivina,
    isPdf,
    pdfNumberOfPages,
    publicationIdentifier,
    publicationView,
    r2Publication,
}) => {
    const [open, setOpen] = React.useState(false);
    const [answer, setAnswer] = React.useState("");
    const [observedSectionPageCounts, setObservedSectionPageCounts] = React.useState<Record<string, number>>({});
    const [savedAt, setSavedAt] = React.useState<string | undefined>(undefined);
    const [sessionStats, setSessionStats] = React.useState<ISessionStats>({
        publicationIdentifier,
        startedAt: Date.now(),
    });

    const title =
        publicationView.documentTitle ||
        readLangString(publicationView.publicationTitle) ||
        "Untitled book";
    const authors = readLangStringList(publicationView.authorsLangString);
    const roughPosition = formatRoughPosition(
        currentLocation,
        isPdf,
        isDivina,
        r2Publication,
        pdfNumberOfPages,
        divinaNumberOfPages,
        divinaContinousEqualTrue,
    );
    const dynamicPagePosition = readDynamicPagePosition(
        currentLocation,
        isPdf,
        isDivina,
        r2Publication,
        pdfNumberOfPages,
        divinaNumberOfPages,
        divinaContinousEqualTrue,
        observedSectionPageCounts,
    );
    const sessionCharacterStats = readSessionCharacterStats(dynamicPagePosition, sessionStats);
    const format = isPdf ? "PDF" : isDivina ? "Visual publication" : "EPUB / publication";

    React.useEffect(() => {
        setObservedSectionPageCounts({});
        setSessionStats({
            publicationIdentifier,
            startedAt: Date.now(),
        });
    }, [publicationIdentifier]);

    React.useEffect(() => {
        const href = currentLocation?.locator?.href;
        const totalColumns = readNumber(currentLocation?.paginationInfo?.totalColumns);
        if (!href || !totalColumns || totalColumns <= 0) {
            return;
        }

        setObservedSectionPageCounts((previousCounts) => {
            if (previousCounts[href] === totalColumns) {
                return previousCounts;
            }

            return {
                ...previousCounts,
                [href]: totalColumns,
            };
        });
    }, [
        currentLocation?.locator?.href,
        currentLocation?.paginationInfo?.totalColumns,
    ]);

    React.useEffect(() => {
        const progression = dynamicPagePosition.globalProgression;
        if (typeof progression !== "number") {
            return;
        }

        setSessionStats((previousStats) => {
            if (previousStats.publicationIdentifier !== publicationIdentifier) {
                return {
                    maxProgression: progression,
                    publicationIdentifier,
                    startProgression: progression,
                    startedAt: Date.now(),
                };
            }

            return {
                ...previousStats,
                maxProgression: typeof previousStats.maxProgression === "number"
                    ? Math.max(previousStats.maxProgression, progression)
                    : progression,
                startProgression: typeof previousStats.startProgression === "number"
                    ? previousStats.startProgression
                    : progression,
            };
        });
    }, [
        dynamicPagePosition.globalProgression,
        publicationIdentifier,
    ]);

    React.useEffect(() => {
        try {
            const raw = window.localStorage.getItem(storageKey(publicationIdentifier));
            if (!raw) {
                setAnswer("");
                setSavedAt(undefined);
                return;
            }

            const saved = JSON.parse(raw) as { answer?: string; savedAt?: string };
            setAnswer(saved.answer || "");
            setSavedAt(saved.savedAt);
        } catch (_error) {
            setAnswer("");
            setSavedAt(undefined);
        }
    }, [publicationIdentifier]);

    const saveAnswer = () => {
        const timestamp = new Date().toISOString();
        window.localStorage.setItem(storageKey(publicationIdentifier), JSON.stringify({
            answer,
            format,
            dynamicPage: dynamicPagePosition,
            publicationIdentifier,
            question: QUESTION,
            roughPosition,
            savedAt: timestamp,
            sessionCharacterStats,
            title,
        }));
        setSavedAt(timestamp);
    };

    return (
        <aside className={stylesReader.booktalk}>
            <button
                className={stylesReader.booktalk_toggle}
                onClick={() => setOpen(!open)}
                title="BookTalk checkpoint"
                aria-expanded={open}
                aria-controls="booktalk-panel"
            >
                BookTalk
            </button>
            {open ?
                <section
                    id="booktalk-panel"
                    className={stylesReader.booktalk_panel}
                    aria-label="BookTalk checkpoint"
                >
                    <div className={stylesReader.booktalk_header}>
                        <div>
                            <p className={stylesReader.booktalk_label}>Current book</p>
                            <h2>{title}</h2>
                            {authors ? <p>{authors}</p> : <></>}
                        </div>
                        <button
                            className={stylesReader.booktalk_close}
                            onClick={() => setOpen(false)}
                            title="Close BookTalk"
                            aria-label="Close BookTalk"
                        >
                            x
                        </button>
                    </div>

                    <dl className={stylesReader.booktalk_meta}>
                        <div>
                            <dt>Format</dt>
                            <dd>{format}</dd>
                        </div>
                        <div>
                            <dt>Rough position</dt>
                            <dd>{roughPosition}</dd>
                        </div>
                        <div>
                            <dt>Rendered page</dt>
                            <dd>
                                {dynamicPagePosition.label}
                                {dynamicPagePosition.helper ?
                                    <span className={stylesReader.booktalk_hint}>{dynamicPagePosition.helper}</span>
                                    : <></>}
                            </dd>
                        </div>
                        <div>
                            <dt>Session chars</dt>
                            <dd>
                                {sessionCharacterStats.label}
                                <span className={stylesReader.booktalk_hint}>{sessionCharacterStats.helper}</span>
                            </dd>
                        </div>
                    </dl>

                    <div className={stylesReader.booktalk_question}>
                        <p className={stylesReader.booktalk_label}>Checkpoint question</p>
                        <p>{QUESTION}</p>
                    </div>

                    <label className={stylesReader.booktalk_answer}>
                        <span>Your response</span>
                        <textarea
                            value={answer}
                            onChange={(event) => setAnswer(event.target.value)}
                            placeholder="Write a quick thought here..."
                        />
                    </label>

                    <div className={stylesReader.booktalk_actions}>
                        <button onClick={saveAnswer}>
                            Save draft
                        </button>
                        {savedAt ? <span>Saved {new Date(savedAt).toLocaleTimeString()}</span> : <></>}
                    </div>
                </section>
                : <></>}
        </aside>
    );
};
