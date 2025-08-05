// Jira Sprint Compare Popup Script
class PopupManager {
    constructor() {
        this.currentTab = null;
        this.differences = [];
        this.init();
    }

    async init() {
        await this.getCurrentTab();
        this.setupEventListeners();
        this.loadSprintList();
    }

    async getCurrentTab() {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        this.currentTab = tabs[0];
    }

    setupEventListeners() {
        document.getElementById('sprintSelect').addEventListener('change', (e) => {
            this.getSprintRapidReport(e.target.value);
        });
    }

    async loadSprintList() {
        try {
            console.log('🔍 팝업: 스프린트 목록 로드 시작...');
            console.log('📋 현재 탭 ID:', this.currentTab?.id);
            
            if (!this.currentTab?.id) {
                console.error('❌ 현재 탭 ID가 없습니다.');
                return;
            }
            
            console.log('📤 팝업: content.js로 메시지 전송...');
            const sprintList = await chrome.tabs.sendMessage(this.currentTab.id, {
                action: 'getSprintList'
            });
            console.log('📥 팝업: 스프린트 목록 응답:', sprintList);
            console.log('📊 응답 타입:', typeof sprintList);
            console.log('📊 응답 길이:', sprintList?.length);
            
            if (sprintList && sprintList.length > 0) {
                console.log('✅ 팝업: 스프린트 목록 로드 성공, 드롭다운 업데이트');
                this.populateSprintDropdown(sprintList);
            } else {
                console.log('❌ 팝업: 스프린트 목록이 비어있음');
            }
        } catch (error) {
            console.error('❌ 팝업: 스프린트 목록 로드 실패:', error);
            console.error('에러 상세:', error.message);
        }
    }

    populateSprintDropdown(sprintList) {
        const sprintSelect = document.getElementById('sprintSelect');
        const currentOptions = sprintSelect.querySelectorAll('option');
        for (let i = 1; i < currentOptions.length; i++) {
            currentOptions[i].remove();
        }
        const completedSprints = sprintList.filter(sprint => sprint.state === 'closed');
        completedSprints.forEach((sprint) => {
            const option = document.createElement('option');
            option.value = sprint.id;
            option.textContent = `${sprint.name} (${sprint.state})`;
            sprintSelect.appendChild(option);
        });
    }

    async getSprintRapidReport(sprintId) {
        if (!sprintId) {
            chrome.tabs.sendMessage(this.currentTab.id, {
                action: 'displayStatusChangesOff'
            });
            return;
        }
        try {
            const rapidReport = await chrome.tabs.sendMessage(this.currentTab.id, {
                action: 'getRapidSprintReport',
                sprintId: sprintId
            });
            if (rapidReport) {
                const extractedData = this.displayRapidReport(rapidReport);
                this.displayRapidDataInUI(extractedData);
                
                // 백로그 페이지에 상태 변화 표시
                await this.showStatusChangesOnBacklog(extractedData.issueStatusMap);
            }
        } catch (error) {
            console.error('Rapid API 호출 실패:', error);
        }
    }

    displayRapidReport(rapidReport) {
        if (!rapidReport.contents) return null;
        const contents = rapidReport.contents;
        const sprint = rapidReport.sprint;
        const issueStatusMap = {};
        if (contents.completedIssues) {
            contents.completedIssues.forEach(issue => {
                issueStatusMap[issue.key] = issue.statusName;
            });
        }
        if (contents.issuesNotCompletedInCurrentSprint) {
            contents.issuesNotCompletedInCurrentSprint.forEach(issue => {
                issueStatusMap[issue.key] = issue.statusName;
            });
        }
        if (contents.puntedIssues) {
            contents.puntedIssues.forEach(issue => {
                issueStatusMap[issue.key] = issue.statusName;
            });
        }
        if (contents.issuesCompletedInAnotherSprint) {
            contents.issuesCompletedInAnotherSprint.forEach(issue => {
                issueStatusMap[issue.key] = issue.statusName;
            });
        }
        const statusBreakdown = {};
        Object.values(issueStatusMap).forEach(status => {
            statusBreakdown[status] = (statusBreakdown[status] || 0) + 1;
        });
        return {
            sprint: sprint,
            issueStatusMap: issueStatusMap,
            statusBreakdown: statusBreakdown,
            totalIssues: Object.keys(issueStatusMap).length
        };
    }

    displayRapidDataInUI(rapidData) {
        if (!rapidData) return;
        const stats = document.querySelectorAll('.stat-card .current');
        if (stats[0]) stats[0].innerHTML = `<div style="font-size: 11px; color: #666; margin-bottom: 8px;">${rapidData.sprint.name}</div><div style="font-size: 12px; line-height: 1.4;">${rapidData.totalIssues}개</div>`;
        if (stats[1]) stats[1].textContent = Object.entries(rapidData.statusBreakdown).map(([status, count]) => `${status}: ${count}개`).join(', ');
        if (stats[2]) stats[2].textContent = Object.keys(rapidData.statusBreakdown).length + '종류';
        this.displayIssueStatusList(rapidData.issueStatusMap);
    }

    displayIssueStatusList(issueStatusMap) {
        const changesList = document.getElementById('statusChangesList');
        changesList.innerHTML = '';

        if (issueStatusMap && Object.keys(issueStatusMap).length > 0) {
            Object.entries(issueStatusMap).forEach(([issueKey, status]) => {
                const changeItem = document.createElement('div');
                changeItem.className = 'change-item';
                
                changeItem.innerHTML = `
                    <span class="issue-key">${issueKey}</span>
                    <div class="change-status">
                        <span class="status-to">${status}</span>
                    </div>
                `;
                
                changesList.appendChild(changeItem);
            });
        } else {
            changesList.innerHTML = '<div class="no-changes">이슈가 없습니다.</div>';
        }
    }

    async extractBacklogStatus() {
        try {
            console.log('🔍 백로그 상태 추출 시작...');
            
            const statusMap = await chrome.tabs.sendMessage(this.currentTab.id, {
                action: 'getBacklogData',
                boardId: this.currentTab.boardId
            });
            
            console.log('📥 백로그 상태 추출 결과:', statusMap);
            
            if (statusMap && Object.keys(statusMap).length > 0) {
                // 백로그 상태를 UI에 표시
                this.displayBacklogStatus(statusMap);
            } else {
                console.log('❌ 백로그에서 이슈를 찾을 수 없습니다.');
            }
            
            return statusMap;
        } catch (error) {
            console.error('❌ 백로그 상태 추출 실패:', error);
        }
    }

    async compareWithBacklog(sprintEndStatusMap) {
        try {
            console.log('🔍 백로그와 스프린트 종료 상태 비교 시작...');
            console.log('스프린트 종료 상태:', sprintEndStatusMap);
            
            // 백로그 현재 상태 가져오기
            const backlogStatusMap = await chrome.tabs.sendMessage(this.currentTab.id, {
                action: 'extractBacklogStatus'
            });
            
            console.log('백로그 현재 상태:', backlogStatusMap);
            
            if (!backlogStatusMap || Object.keys(backlogStatusMap).length === 0) {
                console.log('❌ 백로그에서 이슈를 찾을 수 없습니다.');
                return;
            }
            
            // 상태 비교 및 차이점 찾기
            const differences = [];
            const allIssues = new Set([...Object.keys(sprintEndStatusMap), ...Object.keys(backlogStatusMap)]);
            
            allIssues.forEach(issueKey => {
                const sprintEndStatus = sprintEndStatusMap[issueKey];
                const backlogStatus = backlogStatusMap[issueKey];
                
                if (sprintEndStatus && backlogStatus) {
                    // 두 상태가 다른 경우
                    if (sprintEndStatus !== backlogStatus) {
                        differences.push({
                            issueKey: issueKey,
                            sprintEndStatus: sprintEndStatus,
                            backlogStatus: backlogStatus,
                            type: 'changed'
                        });
                    }
                } else if (sprintEndStatus && !backlogStatus) {
                    // 스프린트에는 있지만 백로그에는 없는 경우
                    differences.push({
                        issueKey: issueKey,
                        sprintEndStatus: sprintEndStatus,
                        backlogStatus: null,
                        type: 'removed'
                    });
                } else if (!sprintEndStatus && backlogStatus) {
                    // 백로그에는 있지만 스프린트에는 없는 경우
                    differences.push({
                        issueKey: issueKey,
                        sprintEndStatus: null,
                        backlogStatus: backlogStatus,
                        type: 'added'
                    });
                }
            });
            
            console.log('📊 상태 차이점:', differences);
            this.differences = differences;

            // 결과 표시
            this.displayComparisonResults(differences, sprintEndStatusMap, backlogStatusMap);
            
        } catch (error) {
            console.error('❌ 상태 비교 실패:', error);
        }
    }

    displayComparisonResults(differences, sprintEndStatusMap, backlogStatusMap) {
        const changesList = document.getElementById('statusChangesList');
        changesList.innerHTML = '';

        // 제목 추가
        const titleDiv = document.createElement('div');
        titleDiv.innerHTML = '<h3 style="margin-bottom: 10px; color: #0052cc;">상태 변화 비교</h3>';
        changesList.appendChild(titleDiv);

        // 통계 정보
        const statsDiv = document.createElement('div');
        const changedCount = differences.filter(d => d.type === 'changed').length;
        const addedCount = differences.filter(d => d.type === 'added').length;
        const removedCount = differences.filter(d => d.type === 'removed').length;
        
        statsDiv.innerHTML = `
            <div style="font-size: 11px; color: #666; margin-bottom: 10px;">
                스프린트 종료: ${Object.keys(sprintEndStatusMap).length}개 | 
                백로그 현재: ${Object.keys(backlogStatusMap).length}개<br>
                상태 변경: ${changedCount}개 | 
                추가: ${addedCount}개 | 
                제거: ${removedCount}개
            </div>
        `;
        changesList.appendChild(statsDiv);

        if (differences.length === 0) {
            const noChangeDiv = document.createElement('div');
            noChangeDiv.className = 'no-changes';
            noChangeDiv.textContent = '상태 변화가 없습니다.';
            changesList.appendChild(noChangeDiv);
            return;
        }

        // 차이점 목록
        differences.forEach(diff => {
            const changeItem = document.createElement('div');
            changeItem.className = 'change-item';
            
            let statusHtml = '';
            let itemClass = '';
            
            if (diff.type === 'changed') {
                statusHtml = `
                    <span class="status-from">${diff.sprintEndStatus}</span>
                    <span class="status-arrow">→</span>
                    <span class="status-to">${diff.backlogStatus}</span>
                `;
                itemClass = 'changed';
            } else if (diff.type === 'added') {
                statusHtml = `
                    <span class="status-added">+ ${diff.backlogStatus}</span>
                `;
                itemClass = 'added';
            } else if (diff.type === 'removed') {
                statusHtml = `
                    <span class="status-removed">- ${diff.sprintEndStatus}</span>
                `;
                itemClass = 'removed';
            }
            
            changeItem.className = `change-item ${itemClass}`;
            changeItem.innerHTML = `
                <span class="issue-key">${diff.issueKey}</span>
                <div class="change-status">
                    ${statusHtml}
                </div>
            `;
            
            changesList.appendChild(changeItem);
        });
    }

    async showStatusChangesOnBacklog(sprintEndStatusMap) {
        try {
            console.log('🔍 백로그 페이지에 상태 변화 표시 시작...');
            console.log('스프린트 종료 상태:', sprintEndStatusMap);
            
            // 백로그 현재 상태 가져오기 (API 사용)
            const backlogStatusMap = await chrome.tabs.sendMessage(this.currentTab.id, {
                action: 'getBacklogData',
                boardId: this.currentTab.boardId
            });
            
            console.log('백로그 현재 상태:', backlogStatusMap);
            
            if (!backlogStatusMap || Object.keys(backlogStatusMap).length === 0) {
                console.log('❌ 백로그에서 이슈를 찾을 수 없습니다.');
                return;
            }
            
            // 상태 비교 및 차이점 찾기
            const differences = [];
            const allIssues = new Set([...Object.keys(sprintEndStatusMap), ...Object.keys(backlogStatusMap)]);
            
            allIssues.forEach(issueKey => {
                const sprintEndStatus = sprintEndStatusMap[issueKey];
                const backlogStatus = backlogStatusMap[issueKey];
                
                if (sprintEndStatus && backlogStatus) {
                    // 두 상태가 다른 경우
                    if (sprintEndStatus !== backlogStatus) {
                        differences.push({
                            issueKey: issueKey,
                            sprintEndStatus: sprintEndStatus,
                            backlogStatus: backlogStatus,
                            type: 'changed'
                        });
                    }
                }
            });
            
            console.log('📊 상태 차이점:', differences);
            
            // 백로그 페이지에 상태 변화 표시
            await chrome.tabs.sendMessage(this.currentTab.id, {
                action: 'displayStatusChangesOnBacklog',
                differences: differences
            });
            
        } catch (error) {
            console.error('❌ 상태 변화 표시 실패:', error);
        }
    }
}
document.addEventListener('DOMContentLoaded', () => {
    new PopupManager();
}); 