import { Type } from "class-transformer";
import { IsArray, IsString, MinLength, ValidateNested } from "class-validator";

export class SaveMedicalPhraseGroupDto {
  @IsString()
  @MinLength(1)
  label!: string;

  @IsArray()
  @IsString({ each: true })
  phrases!: string[];
}

export class SaveMedicalPhrasesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveMedicalPhraseGroupDto)
  groups!: SaveMedicalPhraseGroupDto[];
}
