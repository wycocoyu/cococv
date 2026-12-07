import type { Resume } from '@/types/resume'
import type { ResumeData } from '@/pages/Workspace/v2/types'
import type { SavedResume, StorageAdapter, StorageOperationContext } from './StorageAdapter'
import { stripPhotoFromResumeData, stripPhotoFromSavedResume } from './sanitizeResume'
import { getCompatibleItem, removeCompatibleItem, setCompatibleItem } from '@/utils/storageCompat'
import {
  clearLocalPortraitPhotos,
  deleteLocalPortraitPhoto,
  duplicateLocalPortraitPhoto,
  getLocalPortraitPhoto,
  saveLocalPortraitPhoto,
} from './localPhotoStore'

const STORAGE_KEY = 'cococv_resumes'
const CURRENT_KEY = 'cococv_current'

function withPhoto(item: SavedResume, photo: string | null): SavedResume {
  if (!photo) return item
  const data = item.data as any
  if (!data || typeof data !== 'object') return item
  const basic = data.basic && typeof data.basic === 'object' ? { ...data.basic, photo } : { photo }
  return {
    ...item,
    data: {
      ...data,
      basic,
    },
  }
}

async function hydrateSavedResumePhoto(item: SavedResume): Promise<SavedResume> {
  const photo = await getLocalPortraitPhoto(item.id)
  return withPhoto(item, photo)
}

export class LocalStorageAdapter implements StorageAdapter {
  private readAllResumes(): SavedResume[] {
    try {
      const data = getCompatibleItem(STORAGE_KEY)
      const parsed = data ? (JSON.parse(data) as SavedResume[]) : []
      const sanitized = parsed.map(stripPhotoFromSavedResume)
      if (data && JSON.stringify(parsed) !== JSON.stringify(sanitized)) {
        setCompatibleItem(STORAGE_KEY, JSON.stringify(sanitized))
      }
      return sanitized
    } catch {
      return []
    }
  }

  async getAllResumes(_context?: StorageOperationContext): Promise<SavedResume[]> {
    const resumes = this.readAllResumes()
    return Promise.all(resumes.map((item) => hydrateSavedResumePhoto(item)))
  }

  getCurrentResumeId(): string | null {
    return getCompatibleItem(CURRENT_KEY)
  }

  setCurrentResumeId(id: string | null): void {
    if (id) {
      setCompatibleItem(CURRENT_KEY, id)
    } else {
      removeCompatibleItem(CURRENT_KEY)
    }
  }

  async getResume(id: string, _context?: StorageOperationContext): Promise<SavedResume | null> {
    const resumes = this.readAllResumes()
    const found = resumes.find(r => r.id === id)
    return found ? hydrateSavedResumePhoto(found) : null
  }

  async saveResume(
    resume: Resume | ResumeData,
    id?: string,
    _context?: StorageOperationContext,
  ): Promise<SavedResume> {
    const resumes = this.readAllResumes()
    const now = Date.now()
    const resumeName = (resume as any).basic?.name || (resume as any).name || '未命名简历'
    // 从 ResumeData 中提取 templateType，默认为 'latex'
    const templateType = (resume as ResumeData).templateType || 'latex'
    const rawPhoto = typeof (resume as any)?.basic?.photo === 'string' ? (resume as any).basic.photo : ''
    const sanitizedResume = stripPhotoFromResumeData(resume)

    if (id) {
      const index = resumes.findIndex(r => r.id === id)
      if (index >= 0) {
        const updated: SavedResume = {
          ...resumes[index],
          name: resumeName,
          templateType,
          data: sanitizedResume,
          updatedAt: now
        }
        resumes[index] = updated
        setCompatibleItem(STORAGE_KEY, JSON.stringify(resumes))
        if (rawPhoto) {
          await saveLocalPortraitPhoto(id, rawPhoto)
        } else {
          await deleteLocalPortraitPhoto(id)
        }
        return withPhoto(updated, rawPhoto || null)
      }
    }

    const newResume: SavedResume = {
      id: id || `resume_${now}_${Math.random().toString(36).substr(2, 9)}`,
      name: resumeName,
      templateType,
      data: sanitizedResume,
      createdAt: now,
      updatedAt: now
    }
    resumes.push(newResume)
    setCompatibleItem(STORAGE_KEY, JSON.stringify(resumes))
    if (rawPhoto) {
      await saveLocalPortraitPhoto(newResume.id, rawPhoto)
    } else {
      await deleteLocalPortraitPhoto(newResume.id)
    }
    this.setCurrentResumeId(newResume.id)
    return withPhoto(newResume, rawPhoto || null)
  }

  async deleteResume(id: string, _context?: StorageOperationContext): Promise<boolean> {
    const resumes = this.readAllResumes()
    const filtered = resumes.filter(r => r.id !== id)
    if (filtered.length !== resumes.length) {
      setCompatibleItem(STORAGE_KEY, JSON.stringify(filtered))
      await deleteLocalPortraitPhoto(id)
      if (this.getCurrentResumeId() === id) {
        this.setCurrentResumeId(filtered.length > 0 ? filtered[0].id : null)
      }
      return true
    }
    return false
  }

  async renameResume(
    id: string,
    newName: string,
    _context?: StorageOperationContext,
  ): Promise<boolean> {
    const resumes = this.readAllResumes()
    const index = resumes.findIndex(r => r.id === id)
    if (index >= 0) {
      resumes[index].name = newName
      resumes[index].updatedAt = Date.now()
      setCompatibleItem(STORAGE_KEY, JSON.stringify(resumes))
      return true
    }
    return false
  }

  async duplicateResume(id: string, context?: StorageOperationContext): Promise<SavedResume | null> {
    const original = await this.getResume(id, context)
    if (original) {
      const copied = JSON.parse(JSON.stringify(original.data)) as Resume | ResumeData
      const copiedName = `${original.name} (副本)`
      if ('basic' in copied && copied.basic) copied.basic.name = copiedName
      else (copied as Resume).name = copiedName
      const duplicated = await this.saveResume(copied, undefined, context)
      await duplicateLocalPortraitPhoto(id, duplicated.id)
      return duplicated
    }
    return null
  }

  async updateResumeAlias(
    id: string,
    alias: string,
    _context?: StorageOperationContext,
  ): Promise<boolean> {
    const resumes = this.readAllResumes()
    const index = resumes.findIndex(r => r.id === id)
    if (index >= 0) {
      resumes[index].alias = alias
      resumes[index].updatedAt = Date.now()
      setCompatibleItem(STORAGE_KEY, JSON.stringify(resumes))
      return true
    }
    return false
  }

  async updateResumePinned(
    id: string,
    pinned: boolean,
    _context?: StorageOperationContext,
  ): Promise<boolean> {
    const resumes = this.readAllResumes()
    const index = resumes.findIndex(r => r.id === id)
    if (index >= 0) {
      resumes[index].pinned = pinned
      setCompatibleItem(STORAGE_KEY, JSON.stringify(resumes))
      return true
    }
    return false
  }

  clearAllResumes(): void {
    removeCompatibleItem(STORAGE_KEY)
    removeCompatibleItem(CURRENT_KEY)
    void clearLocalPortraitPhotos()
  }
}
