/**
 * Shared JSDoc type definitions for static type checking (`npm run typecheck`).
 * Zero runtime overhead.
 */

/**
 * @typedef {Object} FixtureItem
 * @property {number} gw
 * @property {boolean} isHome
 * @property {number} opponentId
 * @property {string} opponentShort
 * @property {number} fdr
 * @property {string} label
 * @property {string | null | undefined} kickoffTime
 * @property {number} [teamLambda]
 * @property {number} [oppLambda]
 */

/**
 * @typedef {Object} ExpectedPointsBreakdown
 * @property {number} xMins
 * @property {number} p60
 * @property {number} csProb
 * @property {number} minPts
 * @property {number} attackPts
 * @property {number} csPts
 * @property {number} defConPts
 * @property {number} bonusPts
 * @property {number} cardPts
 */

/**
 * @typedef {Object} ScheduleEntry
 * @property {number} gw
 * @property {string[]} labels
 * @property {number} avgFdr
 * @property {number} count
 */

/**
 * @typedef {Object} PlayerPrediction
 * @property {number} id
 * @property {string} webName
 * @property {string} fullName
 * @property {string} [normalizedWebName]
 * @property {string} [normalizedFullName]
 * @property {string} [normalizedTeamShort]
 * @property {number} teamId
 * @property {string} teamShort
 * @property {string} [teamName]
 * @property {number} positionId
 * @property {string} position
 * @property {number} priceTenths
 * @property {string} price
 * @property {number} ownership
 * @property {number} form
 * @property {number} [ppg]
 * @property {number} [totalPoints]
 * @property {number} minutes
 * @property {number} [xGI90]
 * @property {number} [xG90]
 * @property {number} [xA90]
 * @property {number} [ictIndex]
 * @property {string} [news]
 * @property {string} status
 * @property {string} statusEmoji
 * @property {string} statusLabel
 * @property {number} playProb
 * @property {number} nailedness
 * @property {FixtureItem[]} [gwFixtures]
 * @property {string} fixturesLabel
 * @property {number} fixturesCount
 * @property {boolean} isDGW
 * @property {boolean} isBGW
 * @property {number} avgFdr
 * @property {number} avgFdrNext3
 * @property {number} xP
 * @property {number} xP3
 * @property {number} [valueScore]
 * @property {number} [defCon90]
 * @property {number} [xMins]
 * @property {boolean} [isPenTaker]
 * @property {ExpectedPointsBreakdown} [breakdown]
 * @property {ScheduleEntry[]} [next5Schedule]
 */

/**
 * @typedef {PlayerPrediction & {
 *   pickPosition?: number | null,
 *   multiplier?: number,
 *   isCaptain?: boolean,
 *   isViceCaptain?: boolean
 * }} SquadPlayer
 */

/**
 * @typedef {Object} FormationOptimization
 * @property {string} formation
 * @property {SquadPlayer[]} starters
 * @property {SquadPlayer[]} bench
 * @property {SquadPlayer | null} captain
 * @property {SquadPlayer | null} viceCaptain
 * @property {number} totalXP
 * @property {number} benchXP
 * @property {string | null} currentFormation
 * @property {number | null} currentTotalXP
 * @property {number | null} xpGainVsCurrent
 * @property {boolean} formationChanged
 * @property {SquadPlayer[]} moveIn
 * @property {SquadPlayer[]} moveOut
 */

/**
 * @typedef {Object} FlaggedPlayer
 * @property {SquadPlayer} player
 * @property {number} problemScore
 * @property {string[]} reasons
 * @property {boolean} isStarter
 */

/**
 * @typedef {Object} TransferMove
 * @property {SquadPlayer} out
 * @property {PlayerPrediction} in
 * @property {number} deltaXP1
 * @property {number} deltaXP3
 * @property {number} remainingBankTenths
 * @property {number} problemScore
 * @property {string[]} reasons
 * @property {number} score
 */

/**
 * @typedef {Object} DoubleTransferMove
 * @property {[TransferMove, TransferMove]} moves
 * @property {number} hitCost
 * @property {number} netDeltaXP1
 * @property {number} netDeltaXP3
 * @property {number} remainingBankTenths
 */

/**
 * @typedef {Object} TransferRecommendation
 * @property {number} bankTenths
 * @property {number} freeTransfers
 * @property {boolean} isUnlimitedTransfers
 * @property {string | null} activeChip
 * @property {FlaggedPlayer[]} flaggedPlayers
 * @property {TransferMove[]} topSingleMoves
 * @property {DoubleTransferMove | null} bestDoubleMove
 * @property {string} advice
 */

/**
 * @typedef {Object} ChipEvaluation
 * @property {string} key
 * @property {string} name
 * @property {boolean} available
 * @property {boolean} activeNow
 * @property {number} score
 * @property {boolean} recommended
 * @property {string} reason
 */

/**
 * @typedef {Object} ChipRecommendation
 * @property {number} targetGw
 * @property {string | null} activeChip
 * @property {Array<{ name: string, event: number }>} usedChips
 * @property {ChipEvaluation[]} chips
 * @property {ChipEvaluation | null} bestChip
 * @property {string} summary
 */

/**
 * @typedef {Object} GameweekInfo
 * @property {number} targetGw
 * @property {{ id: number, deadline_time?: string, is_next?: boolean, is_current?: boolean, finished?: boolean } | null} targetEvent
 * @property {number} picksGw
 * @property {{ id: number } | null} picksEvent
 * @property {boolean} isSeasonOver
 */

/**
 * @typedef {Object} ManagerAnalysis
 * @property {GameweekInfo} gwInfo
 * @property {number} picksGw
 * @property {'live' | 'draft' | 'public'} source
 * @property {string | null} activeChip
 * @property {{ name: string, player_first_name: string, player_last_name: string, summary_overall_points: number, summary_overall_rank: number | null }} entry
 * @property {number} bankTenths
 * @property {SquadPlayer[]} squadPlayers
 * @property {FormationOptimization} optimization
 * @property {TransferRecommendation | null} transfers
 * @property {ChipRecommendation | null} chips
 */

export {};
